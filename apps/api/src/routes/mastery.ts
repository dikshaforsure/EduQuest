import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { assertSubjectAccess } from "../scope.js";
import { MASTERED, pCorrect } from "../services/bkt.js";
import { gamesForChapter } from "../services/recommend.js";
import { answerHistory, predictKnowledge, skillKey } from "../services/ml.js";
import { classAttention } from "../services/risk.js";

export const masteryRouter = Router();

/** Student's own mastery per subject and chapter, plus what to practise next. */
masteryRouter.get("/me", requireRole("STUDENT"), async (req, res) => {
  const u = me(req);
  const cls = u.classId ? await prisma.class.findUnique({ where: { id: u.classId } }) : null;
  const subjects = await prisma.subject.findMany({ where: { classId: u.classId ?? "__none__" }, orderBy: { name: "asc" } });
  const rows = await prisma.mastery.findMany({ where: { studentId: u.id }, orderBy: { chapter: "asc" } });

  const weakest = rows.filter((r) => r.pKnown < MASTERED).sort((a, b) => a.pKnown - b.pKnown)[0];
  let recommendation = null;
  if (weakest && cls) {
    const subject = subjects.find((s) => s.id === weakest.subjectId);
    const [best] = await gamesForChapter({ schoolId: u.schoolId, grade: cls.grade, subjectName: subject?.name ?? "", chapter: weakest.chapter, limit: 1 });
    const game = best ?? null;
    recommendation = {
      subjectName: subject?.name,
      chapter: weakest.chapter,
      pKnown: weakest.pKnown,
      reason: `Your mastery of "${weakest.chapter}" is ${Math.round(weakest.pKnown * 100)}%, your lowest. Practising it now gives the biggest gain.`,
      game,
    };
  }

  // Next-answer predictions come from the ML service when it is up, else from the local BKT.
  const history = await answerHistory(u.id, subjects.map((s) => s.id));
  const ml = await predictKnowledge(history);

  res.json({
    engine: ml ? "ml" : "local",
    subjects: subjects.map((s) => ({
      id: s.id,
      name: s.name,
      chapters: rows
        .filter((r) => r.subjectId === s.id)
        .map((r) => {
          const p = ml?.get(skillKey(s.id, r.chapter));
          return { chapter: r.chapter, pKnown: r.pKnown, attempts: r.attempts, pNextCorrect: p?.p_next_correct ?? pCorrect(r.pKnown), model: p?.model ?? "bkt-local", mastered: r.pKnown >= MASTERED };
        }),
    })),
    recommendation,
  });
});

/** Class heatmap: students x chapters for one subject. */
masteryRouter.get("/class", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const { subjectId } = z.object({ subjectId: z.string() }).parse(req.query);
  const subject = await assertSubjectAccess(me(req), subjectId);
  const [students, rows] = await Promise.all([
    prisma.user.findMany({ where: { classId: subject.classId, role: "STUDENT" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.mastery.findMany({ where: { subjectId } }),
  ]);
  const chapters = [...new Set(rows.map((r) => r.chapter))].sort();
  res.json({
    subject: { id: subject.id, name: subject.name, className: subject.class.name },
    chapters,
    students: students.map((s) => ({
      ...s,
      mastery: Object.fromEntries(rows.filter((r) => r.studentId === s.id).map((r) => [r.chapter, r.pKnown])),
    })),
    classAverage: Object.fromEntries(
      chapters.map((c) => {
        const vals = rows.filter((r) => r.chapter === c).map((r) => r.pKnown);
        return [c, vals.reduce((a, b) => a + b, 0) / vals.length];
      }),
    ),
  });
});

/**
 * Students in a subject's class who might need a check-in (Phase 2.3). Teachers and admins only;
 * reasons in plain words, no scores.
 */
masteryRouter.get("/attention", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const { subjectId } = z.object({ subjectId: z.string() }).parse(req.query);
  const subject = await assertSubjectAccess(me(req), subjectId);
  res.json(await classAttention(subject.classId));
});
