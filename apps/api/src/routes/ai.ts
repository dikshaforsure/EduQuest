import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AskResponse } from "@eduquest/shared";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { HttpError, badRequest, notFound, parse } from "../http.js";
import { logger } from "../logger.js";
import { assertSubjectAccess } from "../scope.js";
import { MIN_RELEVANCE, retrieve, type RetrievedChunk } from "../services/rag.js";
import { aiMode, claudeAnswer, claudeQuestions } from "../services/llm.js";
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
const cleanText = (s: string) => s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim();
const isUnavailable = (e: unknown) => e instanceof HttpError && e.code === "AI_UNAVAILABLE";

aiRouter.post("/ask", aiLimiter, async (req, res) => {
  const body = parse(z.object({ subjectId: z.string(), question: z.string().max(500).transform(cleanText).pipe(z.string().min(3)) }), req.body);
  const u = me(req);
  await assertSubjectAccess(u, body.subjectId);
  const chunks = await retrieve({ schoolId: u.schoolId, subjectId: body.subjectId, query: body.question, k: 5 });
  const relevant = chunks.filter((c) => c.score >= MIN_RELEVANCE);

  const cite = (cs: RetrievedChunk[]) => cs.map((c) => ({ chunkId: c.id, documentTitle: c.documentTitle, page: c.page }));
  if (!relevant.length) {
    const out: AskResponse = {
      answer: NOT_FOUND,
      grounded: false,
      citations: [],
      mode: aiMode(),
    };
    return res.json(out);
  }

  if (aiMode() === "claude") {
    try {
      const r = await claudeAnswer({ schoolId: u.schoolId, userId: u.id }, body.question, relevant);
      const out: AskResponse = r.answerable
        ? { answer: r.answer, grounded: true, citations: cite(r.used.map((i) => relevant[i])), mode: "claude" }
        : { answer: "Your class material doesn't answer this clearly. Try asking your teacher.", grounded: false, citations: [], mode: "claude" };
      return res.json(out);
    } catch (err) {
      if (!isUnavailable(err)) throw err;
      logger.warn("Claude unavailable, falling back to offline answer");
    }
  }
  const r = extractiveAnswer(body.question, relevant);
  const out: AskResponse = r
    ? { answer: r.answer, grounded: true, citations: cite(r.used.map((i) => relevant[i])), mode: "offline" }
    : { answer: NOT_FOUND, grounded: false, citations: [], mode: "offline" };
  res.json(out);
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

  let drafts: DraftQuestion[] = [];
  let mode = aiMode();
  if (mode === "claude") {
    try {
      drafts = await claudeQuestions({ schoolId: u.schoolId, userId: u.id }, chunks, {
        chapter: body.chapter,
        count: body.count,
        difficulty: body.difficulty,
        grade: subject.class.grade,
        board: subject.class.board,
      });
    } catch (err) {
      if (!isUnavailable(err)) throw err;
      mode = "offline";
    }
  }
  if (mode === "offline") drafts = clozeQuestions(chunks, body.count);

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
  await prisma.question.createMany({ data: valid });
  res.status(201).json({ created: valid.length, rejected, mode });
});

aiRouter.get("/usage", requireRole("ADMIN"), async (req, res) => {
  const schoolId = me(req).schoolId;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [total, byFeature] = await Promise.all([
    prisma.aiUsage.aggregate({ where: { schoolId, createdAt: { gte: since } }, _sum: { inputTokens: true, outputTokens: true, costUsd: true }, _count: true }),
    prisma.aiUsage.groupBy({
      by: ["feature"],
      where: { schoolId, createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true, costUsd: true },
      _count: true,
    }),
  ]);
  res.json({
    mode: aiMode(),
    last30Days: { calls: total._count, inputTokens: total._sum.inputTokens ?? 0, outputTokens: total._sum.outputTokens ?? 0, costUsd: total._sum.costUsd ?? 0 },
    byFeature: byFeature.map((f) => ({ feature: f.feature, calls: f._count, ...f._sum })),
  });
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
