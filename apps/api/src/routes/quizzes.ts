import { Router } from "express";
import { z } from "zod";
import { prisma, transaction } from "../db.js";
import { me, requireRole } from "../auth.js";
import { badRequest, forbidden, notFound, parse } from "../http.js";
import { assertSubjectAccess } from "../scope.js";
import { DEFAULT_BKT, bktUpdate } from "../services/bkt.js";

export const quizzesRouter = Router();

quizzesRouter.get("/", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const { subjectId } = z.object({ subjectId: z.string() }).parse(req.query);
  await assertSubjectAccess(me(req), subjectId);
  const quizzes = await prisma.quiz.findMany({
    where: { schoolId: me(req).schoolId, subjectId, isPractice: false },
    include: { _count: { select: { questions: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json(quizzes);
});

quizzesRouter.post("/", requireRole("TEACHER"), async (req, res) => {
  const body = parse(
    z.object({ subjectId: z.string(), title: z.string().trim().min(3).max(160), questionIds: z.array(z.string()).min(1).max(30) }),
    req.body,
  );
  await assertSubjectAccess(me(req), body.subjectId);
  const ids = [...new Set(body.questionIds)];
  const found = await prisma.question.count({
    where: { id: { in: ids }, subjectId: body.subjectId, schoolId: me(req).schoolId, status: "APPROVED" },
  });
  if (found !== ids.length) throw badRequest("Only approved questions from this subject can go into a quiz");
  const quiz = await prisma.quiz.create({
    data: {
      schoolId: me(req).schoolId,
      subjectId: body.subjectId,
      title: body.title,
      createdById: me(req).id,
      questions: { create: ids.map((questionId, position) => ({ questionId, position })) },
    },
  });
  res.status(201).json(quiz);
});

async function loadQuiz(id: string, schoolId: string) {
  const quiz = await prisma.quiz.findFirst({
    where: { id, schoolId },
    // A question rejected after the quiz was built drops out of it.
    include: { questions: { where: { question: { status: "APPROVED" } }, include: { question: true }, orderBy: { position: "asc" } } },
  });
  if (!quiz) throw notFound("Quiz");
  if (!quiz.questions.length) throw badRequest("This quiz has no approved questions");
  return quiz;
}

/**
 * Students may open a quiz only when it is assigned to their class, or when it is their own
 * practice quiz (made for them by the Study Coach). Practice quizzes have no assignment.
 */
async function studentAssignment(quiz: { id: string; createdById: string }, student: { id: string; classId: string | null }, assignmentId?: string) {
  if (quiz.createdById === student.id && !assignmentId) return null;
  const quizId = quiz.id;
  const classId = student.classId;
  const a = await prisma.assignment.findFirst({
    where: { quizId, classId: classId ?? "__none__", ...(assignmentId && { id: assignmentId }) },
    orderBy: { createdAt: "desc" },
  });
  if (!a) throw forbidden("This quiz is not assigned to your class");
  return a;
}

quizzesRouter.get("/:id", async (req, res) => {
  const u = me(req);
  const quiz = await loadQuiz(req.params.id, u.schoolId);
  if (u.role === "STUDENT") {
    await studentAssignment(quiz, u);
    // Never send answer keys or explanations before submission.
    return res.json({
      id: quiz.id,
      title: quiz.title,
      questions: quiz.questions.map(({ question: q }) => ({ id: q.id, chapter: q.chapter, prompt: q.prompt, options: q.options })),
    });
  }
  await assertSubjectAccess(u, quiz.subjectId);
  res.json({ id: quiz.id, title: quiz.title, questions: quiz.questions.map((x) => x.question) });
});

quizzesRouter.post("/:id/attempts", requireRole("STUDENT"), async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({
      assignmentId: z.string().optional(),
      answers: z.array(z.object({ questionId: z.string(), selectedIndex: z.number().int().min(0).max(5) })).min(1).max(30),
    }),
    req.body,
  );
  const quiz = await loadQuiz(req.params.id, u.schoolId);
  const assignment = await studentAssignment(quiz, u, body.assignmentId);
  const byId = new Map(quiz.questions.map(({ question }) => [question.id, question]));
  if (body.answers.length !== byId.size || new Set(body.answers.map((a) => a.questionId)).size !== byId.size) {
    throw badRequest("Answer every question exactly once");
  }
  const graded = body.answers.map((a) => {
    const q = byId.get(a.questionId);
    if (!q) throw badRequest("Answer refers to a question that is not in this quiz");
    if (a.selectedIndex >= q.options.length) throw badRequest("Selected option does not exist");
    return { ...a, q, isCorrect: a.selectedIndex === q.correctIndex };
  });
  const score = graded.filter((g) => g.isCorrect).length;

  const attempt = await transaction(async (tx) => {
    // Serialise submissions per student so concurrent attempts can't lose mastery updates.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${u.id}))`;
    // Retakes are allowed for practice, but only the first attempt at a quiz counts as evidence:
    // after it the student has seen the answers, so later attempts would inflate mastery.
    const firstAttempt = (await tx.quizAttempt.count({ where: { quizId: quiz.id, studentId: u.id } })) === 0;
    const attempt = await tx.quizAttempt.create({
      data: {
        quizId: quiz.id,
        studentId: u.id,
        assignmentId: assignment?.id ?? null,
        score,
        total: graded.length,
        answers: {
          create: graded.map((g) => ({
            studentId: u.id,
            questionId: g.q.id,
            subjectId: quiz.subjectId,
            chapter: g.q.chapter,
            selectedIndex: g.selectedIndex,
            isCorrect: g.isCorrect,
          })),
        },
      },
    });
    // Knowledge tracing: update mastery per chapter, in answer order.
    const mastery = new Map<string, { p: number; n: number }>();
    for (const g of firstAttempt ? graded : []) {
      let cur = mastery.get(g.q.chapter);
      if (!cur) {
        const row = await tx.mastery.findUnique({
          where: { studentId_subjectId_chapter: { studentId: u.id, subjectId: quiz.subjectId, chapter: g.q.chapter } },
        });
        cur = { p: row?.pKnown ?? DEFAULT_BKT.pInit, n: row?.attempts ?? 0 };
      }
      mastery.set(g.q.chapter, { p: bktUpdate(cur.p, g.isCorrect), n: cur.n + 1 });
    }
    for (const [chapter, { p, n }] of mastery) {
      await tx.mastery.upsert({
        where: { studentId_subjectId_chapter: { studentId: u.id, subjectId: quiz.subjectId, chapter } },
        create: { studentId: u.id, subjectId: quiz.subjectId, chapter, pKnown: p, attempts: n },
        update: { pKnown: p, attempts: n },
      });
    }
    if (assignment) {
      await tx.assignmentCompletion.upsert({
        where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: u.id } },
        create: { assignmentId: assignment.id, studentId: u.id },
        update: {},
      });
    }
    return { ...attempt, counted: firstAttempt };
  });
  res.status(201).json({ attemptId: attempt.id, score, total: graded.length, countedForMastery: attempt.counted });
});

/** Results with correct answers and explanations, after submission. */
quizzesRouter.get("/attempts/:attemptId", async (req, res) => {
  const u = me(req);
  const attempt = await prisma.quizAttempt.findUnique({ where: { id: req.params.attemptId }, include: { answers: true } });
  if (!attempt) throw notFound("Attempt");
  const quiz = await loadQuiz(attempt.quizId, u.schoolId);
  if (u.role === "STUDENT" && attempt.studentId !== u.id) throw forbidden();
  if (u.role !== "STUDENT") await assertSubjectAccess(u, quiz.subjectId);
  res.json({
    id: attempt.id,
    quizTitle: quiz.title,
    score: attempt.score,
    total: attempt.total,
    createdAt: attempt.createdAt,
    answers: quiz.questions.map(({ question: q }) => {
      const a = attempt.answers.find((x) => x.questionId === q.id);
      return {
        questionId: q.id,
        chapter: q.chapter,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        selectedIndex: a?.selectedIndex ?? null,
        isCorrect: a?.isCorrect ?? false,
        explanation: q.explanation,
      };
    }),
  });
});
