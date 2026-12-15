import { prisma } from "../db.js";
import { predictRisk, type RiskInput } from "./ml.js";

/**
 * "Might need a check-in" (Phase 2.3): which students in a class may fall behind on upcoming work.
 *
 * Builds each student's raw activity from the database and asks the ML service's XGBoost model
 * (trained on OULAD, see apps/ml/reports/risk-oulad.md). If the model is off or unreachable, the
 * same two rules the model was compared against are used instead.
 *
 * What teachers see is a list of students with plain reasons. Scores are never shown, students
 * never see it, and nothing is stored: it is recomputed on each request.
 */

const DAY = 86_400_000;
const GRACE_DAYS = 7; // same grace as the model's training data

/** A reason as a code plus numbers; the web app words it in the teacher's language (Phase 2.5). */
export interface Reason {
  code: "noActivityYet" | "inactiveDays" | "lessActive" | "activeDays" | "missedWork" | "lateWork" | "latestScore" | "scoresDropping" | "dueSoon" | "activityDropped";
  values?: Record<string, number>;
}

export interface Attention {
  id: string;
  name: string;
  reasons: Reason[];
}

export async function classAttention(classId: string, now = new Date()): Promise<{ engine: "ml" | "rules"; students: Attention[]; assignments: number }> {
  const [students, assignments] = await Promise.all([
    prisma.user.findMany({ where: { classId, role: "STUDENT" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.assignment.findMany({ where: { classId }, include: { completions: true }, orderBy: { createdAt: "asc" } }),
  ]);
  if (!students.length) return { engine: "rules", students: [], assignments: 0 };
  const ids = students.map((s) => s.id);
  const start = assignments[0]?.createdAt ?? new Date(now.getTime() - 28 * DAY);
  const day = (d: Date) => Math.max(0, Math.floor((d.getTime() - start.getTime()) / DAY));
  const today = day(now);

  const [attempts, traces] = await Promise.all([
    prisma.quizAttempt.findMany({ where: { studentId: { in: ids } }, select: { studentId: true, assignmentId: true, score: true, total: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    prisma.aiTrace.findMany({ where: { userId: { in: ids }, createdAt: { gte: start } }, select: { userId: true, createdAt: true } }),
  ]);

  const inputs: (RiskInput & { facts: Facts })[] = students.map((s) => {
    const active = new Set<number>();
    for (const a of attempts) if (a.studentId === s.id && a.createdAt >= start) active.add(day(a.createdAt));
    for (const t of traces) if (t.userId === s.id) active.add(day(t.createdAt));
    const due: RiskInput["due"] = [];
    for (const a of assignments) {
      const done = a.completions.find((c) => c.studentId === s.id);
      if (done && done.completedAt >= start) active.add(day(done.completedAt));
      if (!a.dueAt) continue;
      const first = attempts.find((t) => t.studentId === s.id && t.assignmentId === a.id);
      due.push({ due_day: day(a.dueAt), submitted_day: done ? day(done.completedAt) : null, score: first ? (100 * first.score) / Math.max(1, first.total) : null });
    }
    const activeDays = [...active].filter((d) => d <= today).sort((a, b) => a - b);
    return { id: s.id, today, active_days: activeDays, due, facts: facts(today, activeDays, due) };
  });

  const ml = await predictRisk(inputs.map(({ facts: _f, ...r }) => r));
  const byId = new Map(ml?.students.map((r) => [r.id, r]));
  const flagged: Attention[] = [];
  for (const [i, s] of students.entries()) {
    const f = inputs[i].facts;
    const m = byId.get(s.id);
    if (m ? m.flagged : ruleFlag(f)) {
      const reasons = m ? m.reasons.map((r) => explain(r.feature, f)).filter((x): x is Reason => !!x) : ruleReasons(f);
      const unique = [...new Map(reasons.map((r) => [r.code, r])).values()];
      flagged.push({ id: s.id, name: s.name, reasons: unique.length ? unique : [{ code: "activityDropped" }] });
    }
  }
  return { engine: ml ? "ml" : "rules", students: flagged, assignments: assignments.length };
}

interface Facts {
  gap: number | null;
  active14: number;
  activePrev14: number;
  dueSoFar: number;
  missed: number;
  late: number;
  scores: number[];
  dueNext14: number;
}

/** Plain facts behind the features, for wording reasons. Same "known on the day" rule as the model. */
export function facts(today: number, activeDays: number[], due: RiskInput["due"]): Facts {
  const done = due.filter((d) => d.due_day <= today).map((d) => ({ ...d, submitted_day: d.submitted_day !== null && d.submitted_day <= today ? d.submitted_day : null }));
  return {
    gap: activeDays.length ? today - activeDays[activeDays.length - 1] : null,
    active14: activeDays.filter((d) => d > today - 14).length,
    activePrev14: activeDays.filter((d) => d > today - 28 && d <= today - 14).length,
    dueSoFar: done.length,
    missed: done.filter((d) => (d.submitted_day === null && today > d.due_day + GRACE_DAYS) || (d.submitted_day !== null && d.submitted_day > d.due_day + GRACE_DAYS)).length,
    late: done.filter((d) => d.submitted_day !== null && d.submitted_day > d.due_day && d.submitted_day <= d.due_day + GRACE_DAYS).length,
    scores: done.filter((d) => d.score !== null && d.submitted_day !== null).map((d) => d.score!),
    dueNext14: due.filter((d) => d.due_day > today && d.due_day <= today + 14).length,
  };
}

/** The baseline from the evaluation: two weeks of silence, or half the work so far missed. */
export const ruleFlag = (f: Facts) => (f.gap === null || f.gap >= 14) || (f.dueSoFar > 0 && f.missed / f.dueSoFar >= 0.5);

function ruleReasons(f: Facts) {
  return [f.gap === null || f.gap >= 14 ? explain("days_since_last_activity", f) : null, f.dueSoFar && f.missed / f.dueSoFar >= 0.5 ? explain("missed_rate", f) : null].filter((x): x is Reason => !!x);
}

/** Model feature -> a reason a teacher can act on. Context-only features return null. */
export function explain(feature: string, f: Facts): Reason | null {
  switch (feature) {
    case "days_since_last_activity":
      return f.gap === null ? { code: "noActivityYet" } : { code: "inactiveDays", values: { days: f.gap } };
    case "active_days_14":
    case "active_days_prev_14":
    case "activity_change":
      return f.active14 < f.activePrev14 ? { code: "lessActive", values: { recent: f.active14, before: f.activePrev14 } } : { code: "activeDays", values: { days: f.active14 } };
    case "missed_rate":
    case "due_so_far":
      return f.missed ? { code: "missedWork", values: { missed: f.missed, total: f.dueSoFar } } : null;
    case "late_rate":
      return f.late ? { code: "lateWork", values: { count: f.late } } : null;
    case "last_score":
    case "mean_score":
      return f.scores.length ? { code: "latestScore", values: { pct: Math.round(f.scores[f.scores.length - 1]) } } : null;
    case "score_trend": {
      if (f.scores.length < 2) return null;
      const last = f.scores[f.scores.length - 1];
      const avg = f.scores.slice(0, -1).reduce((a, b) => a + b, 0) / (f.scores.length - 1);
      return last < avg ? { code: "scoresDropping", values: { latest: Math.round(last), before: Math.round(avg) } } : null;
    }
    case "due_next_14":
      return f.dueNext14 ? { code: "dueSoon", values: { count: f.dueNext14 } } : null;
    default:
      return null;
  }
}
