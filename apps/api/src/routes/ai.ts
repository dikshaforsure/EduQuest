import { safetyReply, unsafeRequest } from "../services/guardrails.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AskResponse } from "@eduquest/shared";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { badRequest, cleanText, notFound, parse } from "../http.js";
import { logger } from "../logger.js";
import { assertSubjectAccess } from "../scope.js";
import { MIN_RELEVANCE, embedQuery, retrieve, type RetrievedChunk } from "../services/rag.js";
import { aiMode, isFallbackError, llmAnswer, llmQuestions, schoolAi, tokensToday, type AiMode } from "../services/llm.js";
import { requireStudentAi } from "../scope.js";
import { cachedAnswer, storeAnswer } from "../services/answer-cache.js";
import { withTrace } from "../services/trace.js";
import { difficultyBand } from "../services/irt.js";
import { alignInBackground } from "../services/align.js";

const BAND_CENTRE = { easy: -1.25, medium: 0, hard: 1.25 } as const;
import { clozeQuestions, extractiveAnswer, type DraftQuestion } from "../services/offline.js";
import { questionBody } from "./questions.js";

export const aiRouter = Router();

// Per-user limit on AI endpoints keeps cost and abuse bounded.
const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many AI requests. Please wait a few minutes." } },
});

const NOT_FOUND = "I couldn't find this in your class material. Try rephrasing, or ask your teacher to upload notes on this topic.";

aiRouter.post("/ask", aiLimiter, requireStudentAi, async (req, res) => {
  const body = parse(z.object({ subjectId: z.string(), question: z.string().max(500).transform(cleanText).pipe(z.string().min(3)) }), req.body);
  const u = me(req);
  await assertSubjectAccess(u, body.subjectId);
  const { result, traceId } = await withTrace(
    { schoolId: u.schoolId, userId: u.id },
    { feature: "ask", input: body.question },
    () => answer(u.schoolId, u.id, body.subjectId, body.question),
    (r) => ({ mode: r.blocked ? "guardrail" : r.cached ? "cache" : r.mode, output: r.answer }),
  );
  res.json({ ...result, traceId } satisfies AskResponse);
});

async function answer(schoolId: string, userId: string, subjectId: string, question: string): Promise<AskResponse> {
  // Checked before retrieval or any model call, in every mode.
  const unsafe = unsafeRequest(question);
  if (unsafe) return { answer: safetyReply(unsafe), grounded: false, citations: [], mode: aiMode(), blocked: "unsafe" };
  const vector = await embedQuery(question);
  const hit = await cachedAnswer<AskResponse>(schoolId, subjectId, vector);
  if (hit) return { ...hit.response, cached: true };

  const chunks = await retrieve({ schoolId, subjectId, query: question, vector, k: 5 });
  const relevant = chunks.filter((c) => c.score >= MIN_RELEVANCE);
  const cite = (cs: RetrievedChunk[]) => cs.map((c) => ({ chunkId: c.id, documentId: c.documentId, documentTitle: c.documentTitle, page: c.page }));
  if (!relevant.length) return { answer: NOT_FOUND, grounded: false, citations: [], mode: aiMode() };

  if (aiMode() !== "offline") {
    try {
      const r = await llmAnswer({ schoolId, userId }, question, relevant);
      const out: AskResponse = r.answerable
        ? { answer: r.answer, grounded: true, citations: cite(r.used.map((i) => relevant[i])), mode: r.provider }
        : { answer: "Your class material doesn't answer this clearly. Try asking your teacher.", grounded: false, citations: [], mode: r.provider };
      // Only LLM answers are cached: they are the ones that cost tokens.
      await storeAnswer(schoolId, subjectId, question, vector, out);
      return out;
    } catch (err) {
      if (!isFallbackError(err)) throw err;
      logger.warn({ code: (err as { code?: string }).code }, "AI unavailable or over budget, falling back to offline answer");
    }
  }
  const r = extractiveAnswer(question, relevant);
  return r
    ? { answer: r.answer, grounded: true, citations: cite(r.used.map((i) => relevant[i])), mode: "offline" }
    : { answer: NOT_FOUND, grounded: false, citations: [], mode: "offline" };
}

/** 👍/👎 on an AI result. Only the person who made the request can rate it. */
aiRouter.post("/feedback", async (req, res) => {
  const body = parse(
    z.object({ traceId: z.string().max(64), rating: z.union([z.literal(1), z.literal(-1)]), comment: z.string().trim().max(500).optional() }),
    req.body,
  );
  const u = me(req);
  const r = await prisma.aiTrace.updateMany({
    where: { id: body.traceId, userId: u.id, schoolId: u.schoolId },
    data: { rating: body.rating, feedbackComment: body.comment ?? null },
  });
  if (!r.count) throw notFound("AI result");
  res.json({ ok: true });
});

aiRouter.post("/generate-questions", requireRole("TEACHER"), aiLimiter, async (req, res) => {
  const body = parse(
    z.object({
      subjectId: z.string(),
      documentId: z.string().optional(),
      chapter: z.string().trim().min(1).max(160).transform(cleanText),
      count: z.number().int().min(1).max(15),
      difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
    }),
    req.body,
  );
  const u = me(req);
  const subject = await assertSubjectAccess(u, body.subjectId);
  if (body.documentId) {
    const doc = await prisma.document.findFirst({ where: { id: body.documentId, schoolId: u.schoolId, subjectId: body.subjectId } });
    if (!doc) throw badRequest("Pick a document from this subject");
    if (doc.status !== "READY") throw badRequest("This document is still processing or failed to process");
  }
  const chunks = await retrieve({
    schoolId: u.schoolId,
    subjectId: body.subjectId,
    documentId: body.documentId,
    query: body.chapter,
    k: Math.min(10, body.count + 3),
  });
  if (!chunks.length) throw badRequest("Upload a PDF for this subject first; questions are generated from your material");

  // Difficulty targeting (Phase 1.3): show the model questions THIS class found easy/medium/hard,
  // judged by IRT calibration on real answers rather than by the model's own guess.
  const calibrated = await prisma.question.findMany({
    where: { subjectId: body.subjectId, status: "APPROVED", irtB: { not: null }, irtN: { gte: 20 } },
    select: { prompt: true, irtB: true },
  });
  const examples = calibrated
    .filter((q) => difficultyBand(q.irtB!) === body.difficulty)
    .sort((a, b) => Math.abs(a.irtB! - BAND_CENTRE[body.difficulty]) - Math.abs(b.irtB! - BAND_CENTRE[body.difficulty]))
    .slice(0, 3)
    .map((q) => q.prompt);

  const { result: gen, traceId } = await withTrace(
    { schoolId: u.schoolId, userId: u.id },
    { feature: "generate_questions", input: `${body.count} ${body.difficulty} questions on "${body.chapter}"` },
    async () => {
      if (aiMode() !== "offline") {
        try {
          const r = await llmQuestions({ schoolId: u.schoolId, userId: u.id }, chunks, {
            chapter: body.chapter,
            count: body.count,
            difficulty: body.difficulty,
            grade: subject.class.grade,
            board: subject.class.board,
            examples,
          });
          return { drafts: r.questions as DraftQuestion[], mode: r.provider as AiMode };
        } catch (err) {
          if (!isFallbackError(err)) throw err;
        }
      }
      const have = await prisma.question.findMany({ where: { subjectId: body.subjectId }, select: { prompt: true } });
      return { drafts: clozeQuestions(chunks, body.count, new Set(have.map((q) => q.prompt.toLowerCase().trim()))), mode: "offline" as AiMode };
    },
    (r) => ({ mode: r.mode, output: r.drafts.map((d) => d.prompt).join("\n") }),
  );
  const { drafts, mode } = gen;

  // Validate every draft and drop duplicates before anything is saved.
  const existing = await prisma.question.findMany({ where: { subjectId: body.subjectId }, select: { prompt: true } });
  const seen = new Set(existing.map((q) => q.prompt.toLowerCase().trim()));
  const valid = [];
  let rejected = 0;
  for (const d of drafts.slice(0, body.count)) {
    const check = questionBody.safeParse({ chapter: body.chapter, ...d });
    const key = d.prompt?.toLowerCase().trim();
    if (!check.success || d.options.length !== 4 || seen.has(key)) {
      rejected++;
      continue;
    }
    seen.add(key);
    const src = chunks[d.sourceIndex];
    valid.push({
      ...check.data,
      schoolId: u.schoolId,
      subjectId: body.subjectId,
      documentId: src?.documentId ?? body.documentId ?? null,
      sourceChunkIds: src ? [src.id] : [],
      status: "DRAFT" as const,
      origin: "AI" as const,
      createdById: u.id,
    });
  }
  const created = await prisma.question.createManyAndReturn({ data: valid, select: { id: true, chapter: true, prompt: true } });
  alignInBackground(created.map((q) => ({ type: "QUESTION" as const, id: q.id, text: `${q.chapter}. ${q.prompt}`, subject: subject.name })));
  res.status(201).json({ created: valid.length, rejected, mode, calibratedExamples: examples.length, traceId });
});

aiRouter.get("/usage", requireRole("ADMIN"), async (req, res) => {
  const schoolId = me(req).schoolId;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [total, byFeature, byModel, today, cacheHits, llmAsks, ratings, policy] = await Promise.all([
    prisma.aiUsage.aggregate({ where: { schoolId, createdAt: { gte: since } }, _sum: { inputTokens: true, outputTokens: true, costUsd: true }, _count: true }),
    prisma.aiUsage.groupBy({
      by: ["feature"],
      where: { schoolId, createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true, costUsd: true },
      _count: true,
    }),
    prisma.aiUsage.groupBy({ by: ["model"], where: { schoolId, createdAt: { gte: since } }, _count: true }),
    tokensToday(schoolId),
    prisma.aiTrace.count({ where: { schoolId, feature: "ask", mode: "cache", createdAt: { gte: since } } }),
    prisma.aiTrace.aggregate({
      where: { schoolId, feature: "ask", mode: { in: ["claude", "gemini"] }, inputTokens: { gt: 0 }, createdAt: { gte: since } },
      _avg: { inputTokens: true, outputTokens: true },
      _count: true,
    }),
    prisma.aiTrace.groupBy({ by: ["rating"], where: { schoolId, rating: { not: null }, createdAt: { gte: since } }, _count: true }),
    schoolAi(schoolId),
  ]);
  const avgAskTokens = (llmAsks._avg.inputTokens ?? 0) + (llmAsks._avg.outputTokens ?? 0);
  res.json({
    mode: policy.llmEnabled ? aiMode() : "offline",
    last30Days: { calls: total._count, inputTokens: total._sum.inputTokens ?? 0, outputTokens: total._sum.outputTokens ?? 0, costUsd: total._sum.costUsd ?? 0 },
    byFeature: byFeature.map((f) => ({ feature: f.feature, calls: f._count, ...f._sum })),
    byModel: byModel.map((m) => ({ model: m.model, calls: m._count })),
    budget: { tokensToday: today, dailyLimit: policy.dailyLimit, llmEnabled: policy.llmEnabled },
    cache: {
      hits: cacheHits,
      llmAnswers: llmAsks._count,
      hitRate: cacheHits + llmAsks._count ? cacheHits / (cacheHits + llmAsks._count) : 0,
      tokensSaved: Math.round(cacheHits * avgAskTokens),
    },
    feedback: {
      up: ratings.find((r) => r.rating === 1)?._count ?? 0,
      down: ratings.find((r) => r.rating === -1)?._count ?? 0,
    },
  });
});

/** Observability: recent AI traces for the school, newest first. */
aiRouter.get("/traces", requireRole("ADMIN"), async (req, res) => {
  const q = z
    .object({ feature: z.string().max(40).optional(), status: z.enum(["ok", "error"]).optional(), rating: z.enum(["up", "down"]).optional() })
    .parse(req.query);
  const traces = await prisma.aiTrace.findMany({
    where: {
      schoolId: me(req).schoolId,
      ...(q.feature && { feature: q.feature }),
      ...(q.status === "ok" && { status: "ok" }),
      ...(q.status === "error" && { status: { not: "ok" } }),
      ...(q.rating && { rating: q.rating === "up" ? 1 : -1 }),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(traces.map((t) => t.userId))] } }, select: { id: true, name: true, role: true } });
  const byId = new Map(users.map((x) => [x.id, x]));
  res.json(traces.map((t) => ({ ...t, user: byId.get(t.userId) ?? null })));
});

aiRouter.get("/traces/:id", requireRole("ADMIN"), async (req, res) => {
  const trace = await prisma.aiTrace.findFirst({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!trace) throw notFound("Trace");
  const generations = await prisma.aiUsage.findMany({ where: { traceId: trace.id }, orderBy: { createdAt: "asc" } });
  res.json({ ...trace, generations });
});

// Source passages behind an AI question, so a reviewer can check it.
aiRouter.get("/chunks/:id", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const chunk = await prisma.chunk.findFirst({
    where: { id: req.params.id, schoolId: me(req).schoolId },
    select: { id: true, page: true, text: true, subjectId: true, document: { select: { title: true } } },
  });
  if (!chunk) throw notFound("Source");
  await assertSubjectAccess(me(req), chunk.subjectId);
  res.json(chunk);
});
