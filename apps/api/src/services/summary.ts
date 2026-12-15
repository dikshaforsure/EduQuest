import { prisma } from "../db.js";
import { MASTERED } from "./bkt.js";

const DAY = 86_400_000;

/**
 * One student's week, for parents (Phase 2.5): activity, quizzes, assignments and where mastery stands.
 * Plain numbers and titles, no AI and no risk score; the parent page and the weekly email both use it.
 */
export async function weeklySummary(studentId: string, now = new Date()) {
  const from = new Date(now.getTime() - 7 * DAY);
  const student = await prisma.user.findUniqueOrThrow({
    where: { id: studentId },
    select: { id: true, name: true, classId: true, class: { select: { name: true } } },
  });
  const classId = student.classId ?? "__none__";
  const [attempts, assignments, mastery, subjects, traces] = await Promise.all([
    prisma.quizAttempt.findMany({ where: { studentId, createdAt: { gte: from, lte: now } }, select: { score: true, total: true, createdAt: true } }),
    prisma.assignment.findMany({ where: { classId }, include: { completions: { where: { studentId } } }, orderBy: { dueAt: "asc" } }),
    prisma.mastery.findMany({ where: { studentId }, orderBy: { chapter: "asc" } }),
    prisma.subject.findMany({ where: { classId }, select: { id: true, name: true } }),
    prisma.aiTrace.findMany({ where: { userId: studentId, createdAt: { gte: from, lte: now } }, select: { createdAt: true } }),
  ]);
  const doneAt = (a: (typeof assignments)[number]) => a.completions[0]?.completedAt;
  const days = new Set(
    [...attempts.map((a) => a.createdAt), ...traces.map((t) => t.createdAt), ...assignments.map(doneAt).filter((d): d is Date => !!d && d >= from && d <= now)].map(
      (d) => d.toISOString().slice(0, 10),
    ),
  );
  const subjectName = new Map(subjects.map((s) => [s.id, s.name]));
  const pct = attempts.length ? Math.round((100 * attempts.reduce((s, a) => s + a.score / Math.max(1, a.total), 0)) / attempts.length) : null;
  return {
    student: { id: student.id, name: student.name, className: student.class?.name ?? null },
    from: from.toISOString(),
    to: now.toISOString(),
    activeDays: days.size,
    quizzes: { count: attempts.length, averagePct: pct },
    completedThisWeek: assignments.filter((a) => {
      const d = doneAt(a);
      return d && d >= from && d <= now;
    }).length,
    overdue: assignments.filter((a) => a.dueAt && a.dueAt < now && !doneAt(a)).map((a) => ({ title: a.title, dueAt: a.dueAt!.toISOString() })),
    upcoming: assignments
      .filter((a) => a.dueAt && a.dueAt >= now && a.dueAt <= new Date(now.getTime() + 7 * DAY) && !doneAt(a))
      .map((a) => ({ title: a.title, dueAt: a.dueAt!.toISOString() })),
    chapters: mastery.map((m) => ({ subject: subjectName.get(m.subjectId) ?? "", chapter: m.chapter, pKnown: m.pKnown, mastered: m.pKnown >= MASTERED })),
  };
}
export type WeeklySummary = Awaited<ReturnType<typeof weeklySummary>>;
