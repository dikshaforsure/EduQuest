import { z } from "zod";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { prisma } from "../db.js";

/**
 * Client for the Python ML service (apps/ml, Phase 2.1).
 *
 * Every call is optional: on a timeout, an error or a bad response it returns null and the caller
 * uses the TypeScript BKT instead. After a failure the client stops calling for COOL_DOWN_MS, so a
 * dead service costs one timeout, not one per request.
 */

const COOL_DOWN_MS = 30_000;
let downUntil = 0;

const Prediction = z.object({
  skill: z.string(),
  p_known: z.number().min(0).max(1),
  p_next_correct: z.number().min(0).max(1),
  mastered: z.boolean(),
  model: z.string(),
});
const PredictResponse = z.object({ predictions: z.array(Prediction) });
export type MlPrediction = z.infer<typeof Prediction>;

export const mlConfigured = () => !!env.ML_SERVICE_URL;

async function call<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T | null> {
  if (!env.ML_SERVICE_URL || Date.now() < downUntil) return null;
  try {
    const res = await fetch(new URL(path, env.ML_SERVICE_URL), {
      method: "POST",
      headers: { "content-type": "application/json", ...(env.ML_SERVICE_TOKEN && { "x-internal-token": env.ML_SERVICE_TOKEN }) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(env.ML_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`ML service returned ${res.status}`);
    return schema.parse(await res.json());
  } catch (err) {
    downUntil = Date.now() + COOL_DOWN_MS;
    logger.warn({ err: (err as Error).message, path }, "ML service unavailable, using local model");
    return null;
  }
}

/** For tests. */
export const resetMlClient = () => {
  downUntil = 0;
};

export async function predictKnowledge(skills: { skill: string; answers: boolean[] }[]) {
  if (!skills.length) return null;
  const r = await call("/v1/knowledge/predict", { skills }, PredictResponse);
  return r ? new Map(r.predictions.map((p) => [p.skill, p])) : null;
}

/**
 * A student's answer history for one subject, grouped by chapter, oldest first.
 * Only first attempts at each quiz count, the same rule the stored BKT mastery uses.
 */
export async function answerHistory(studentId: string, subjectIds: string[]) {
  const attempts = await prisma.quizAttempt.findMany({
    where: { studentId },
    orderBy: { createdAt: "asc" },
    select: { id: true, quizId: true },
  });
  const first = new Map<string, string>();
  for (const a of attempts) if (!first.has(a.quizId)) first.set(a.quizId, a.id);
  const events = await prisma.answerEvent.findMany({
    where: { studentId, subjectId: { in: subjectIds }, attemptId: { in: [...first.values()] } },
    orderBy: [{ answeredAt: "asc" }, { id: "asc" }],
    select: { subjectId: true, chapter: true, isCorrect: true },
  });
  const bySkill = new Map<string, { subjectId: string; chapter: string; answers: boolean[] }>();
  for (const e of events) {
    const key = `${e.subjectId}::${e.chapter}`;
    const cur = bySkill.get(key) ?? { subjectId: e.subjectId, chapter: e.chapter, answers: [] };
    cur.answers.push(e.isCorrect);
    bySkill.set(key, cur);
  }
  return bySkill;
}
