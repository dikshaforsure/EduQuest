import { Router } from "express";
import { z } from "zod";
import { prisma, transaction } from "../db.js";
import { me, requireRole } from "../auth.js";
import { parse } from "../http.js";
import { assertSubjectAccess } from "../scope.js";
import { difficultyBand, fit2PL, flagsFor, type Response } from "../services/irt.js";

/** Question quality: IRT 2PL calibration of the question bank from real answers. */
export const analyticsRouter = Router();
analyticsRouter.use(requireRole("TEACHER", "ADMIN"));

/** Each student's FIRST answer to each question: retakes would make items look easier than they are. */
async function firstResponses(subjectId: string): Promise<Response[]> {
  const events = await prisma.answerEvent.findMany({
    where: { subjectId },
    select: { studentId: true, questionId: true, isCorrect: true },
    orderBy: { answeredAt: "asc" },
  });
  const seen = new Map<string, Response>();
  for (const e of events) {
    const key = `${e.studentId}:${e.questionId}`;
    if (!seen.has(key)) seen.set(key, { person: e.studentId, item: e.questionId, correct: e.isCorrect });
  }
  return [...seen.values()];
}

analyticsRouter.get("/questions", async (req, res) => {
  const { subjectId } = z.object({ subjectId: z.string() }).parse(req.query);
  await assertSubjectAccess(me(req), subjectId);
  const [questions, responses] = await Promise.all([
    prisma.question.findMany({
      where: { schoolId: me(req).schoolId, subjectId, status: { not: "DRAFT" } },
      orderBy: [{ chapter: "asc" }, { createdAt: "asc" }],
    }),
    firstResponses(subjectId),
  ]);
  const stats = new Map<string, { n: number; correct: number }>();
  for (const r of responses) {
    const s = stats.get(r.item) ?? { n: 0, correct: 0 };
    s.n++;
    s.correct += r.correct ? 1 : 0;
    stats.set(r.item, s);
  }
  res.json({
    students: new Set(responses.map((r) => r.person)).size,
    responses: responses.length,
    calibratedAt: questions.reduce<Date | null>((m, q) => (q.calibratedAt && (!m || q.calibratedAt > m) ? q.calibratedAt : m), null),
    questions: questions.map((q) => {
      const s = stats.get(q.id);
      const calibrated = q.irtA != null && q.irtB != null;
      return {
        id: q.id,
        chapter: q.chapter,
        prompt: q.prompt,
        status: q.status,
        n: s?.n ?? 0,
        pValue: s ? s.correct / s.n : null,
        a: q.irtA,
        b: q.irtB,
        band: calibrated && q.irtN >= 20 ? difficultyBand(q.irtB!) : null,
        flags: calibrated ? flagsFor(q.irtA!, q.irtB!, q.irtN) : [],
        calibratedAt: q.calibratedAt,
      };
    }),
  });
});

analyticsRouter.post("/calibrate", async (req, res) => {
  const { subjectId } = parse(z.object({ subjectId: z.string() }), req.body);
  await assertSubjectAccess(me(req), subjectId);
  const responses = await firstResponses(subjectId);
  if (!responses.length) {
    res.json({ calibrated: 0, students: 0, responses: 0, iterations: 0 });
    return;
  }
  const fit = fit2PL(responses);
  const now = new Date();
  await transaction(async (tx) => {
    for (const f of fit.items) {
      await tx.question.updateMany({
        where: { id: f.item, schoolId: me(req).schoolId },
        data: { irtA: f.a, irtB: f.b, irtN: f.n, calibratedAt: now },
      });
    }
  });
  req.log.info({ subjectId, items: fit.items.length, responses: responses.length, iterations: fit.iterations }, "irt calibrated");
  res.json({
    calibrated: fit.items.length,
    students: Object.keys(fit.abilities).length,
    responses: responses.length,
    iterations: fit.iterations,
    flagged: fit.items.filter((f) => f.flags.length && !f.flags.includes("INSUFFICIENT_DATA")).length,
  });
});
