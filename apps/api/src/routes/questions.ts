import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { HttpError, badRequest, notFound, parse } from "../http.js";
import { assertSubjectAccess } from "../scope.js";
import { alignInBackground, outcomeTags } from "../services/align.js";

/** Question bank. AI drafts land here as DRAFT; only APPROVED questions can go into quizzes. */
export const questionsRouter = Router();
questionsRouter.use(requireRole("TEACHER", "ADMIN"));

export const questionBody = z
  .object({
    chapter: z.string().trim().min(1).max(160),
    prompt: z.string().trim().min(5).max(1000),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
    correctIndex: z.number().int().min(0),
    explanation: z.string().trim().max(2000).default(""),
  })
  .refine((q) => q.correctIndex < q.options.length, { message: "correctIndex must point at an option", path: ["correctIndex"] })
  .refine((q) => new Set(q.options.map((o) => o.toLowerCase())).size === q.options.length, {
    message: "options must be different",
    path: ["options"],
  });

questionsRouter.get("/", async (req, res) => {
  const q = z
    .object({ subjectId: z.string(), status: z.enum(["DRAFT", "APPROVED", "REJECTED"]).optional() })
    .parse(req.query);
  await assertSubjectAccess(me(req), q.subjectId);
  const questions = await prisma.question.findMany({
    where: { schoolId: me(req).schoolId, subjectId: q.subjectId, ...(q.status && { status: q.status }) },
    orderBy: [{ chapter: "asc" }, { createdAt: "desc" }],
  });
  const tags = await outcomeTags("QUESTION", questions.map((x) => x.id));
  res.json(questions.map((x) => ({ ...x, outcomes: tags.get(x.id) ?? [] })));
});

questionsRouter.post("/", async (req, res) => {
  const { subjectId } = parse(z.object({ subjectId: z.string() }), req.body);
  const body = parse(questionBody, req.body);
  const subject = await assertSubjectAccess(me(req), subjectId);
  const q = await prisma.question.create({
    data: { ...body, subjectId, schoolId: me(req).schoolId, status: "APPROVED", origin: "MANUAL", createdById: me(req).id },
  });
  alignInBackground([{ type: "QUESTION", id: q.id, text: `${q.chapter}. ${q.prompt}`, subject: subject.name }]);
  res.status(201).json(q);
});

/** Edit, approve or reject. This is the human-in-the-loop step for AI drafts. */
questionsRouter.patch("/:id", async (req, res) => {
  const existing = await prisma.question.findFirst({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!existing) throw notFound("Question");
  await assertSubjectAccess(me(req), existing.subjectId);
  const status = z.enum(["DRAFT", "APPROVED", "REJECTED"]).optional().parse(req.body?.status);
  const hasEdits = ["chapter", "prompt", "options", "correctIndex", "explanation"].some((k) => k in (req.body ?? {}));
  const edits = hasEdits ? parse(questionBody, { ...existing, ...req.body }) : {};
  if (!status && !hasEdits) throw badRequest("Nothing to update");
  if (hasEdits && (await prisma.answerEvent.count({ where: { questionId: existing.id } }))) {
    // Past results must keep meaning what they meant when graded.
    throw new HttpError(409, "Students have already answered this question. Reject it and write a new one instead.", "CONFLICT");
  }
  const q = await prisma.question.update({ where: { id: existing.id }, data: { ...edits, ...(status && { status }) } });
  res.json(q);
});

questionsRouter.delete("/:id", async (req, res) => {
  const existing = await prisma.question.findFirst({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!existing) throw notFound("Question");
  await assertSubjectAccess(me(req), existing.subjectId);
  await prisma.question.delete({ where: { id: existing.id } });
  res.json({ ok: true });
});
