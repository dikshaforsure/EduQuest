import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { me, requireRole } from "../auth.js";
import { badRequest, forbidden, notFound, parse } from "../http.js";
import { assertTeachesClass } from "../scope.js";
import "../services/notify.js"; // registers the in-process notification jobs
import { enqueue } from "../services/queue.js";

export const assignmentsRouter = Router();

assignmentsRouter.post("/", requireRole("TEACHER"), async (req, res) => {
  const body = parse(
    z.object({
      classId: z.string(),
      type: z.enum(["GAME", "QUIZ"]),
      gameId: z.string().optional(),
      quizId: z.string().optional(),
      title: z.string().trim().max(160).optional(),
      dueAt: z.string().datetime({ offset: true }).optional(),
    }),
    req.body,
  );
  const u = me(req);
  await assertTeachesClass(u, body.classId);
  let title = body.title;
  if (body.type === "GAME") {
    if (!body.gameId) throw badRequest("Pick a game");
    const game = await prisma.game.findFirst({ where: { id: body.gameId, OR: [{ schoolId: null }, { schoolId: u.schoolId }] } });
    if (!game) throw notFound("Game");
    title ||= game.title;
  } else {
    if (!body.quizId) throw badRequest("Pick a quiz");
    const quiz = await prisma.quiz.findFirst({ where: { id: body.quizId, schoolId: u.schoolId } });
    if (!quiz) throw notFound("Quiz");
    const subject = await prisma.subject.findUnique({ where: { id: quiz.subjectId } });
    if (subject?.classId !== body.classId) throw badRequest("This quiz belongs to another class's subject");
    title ||= quiz.title;
  }
  const a = await prisma.assignment.create({
    data: {
      schoolId: u.schoolId,
      classId: body.classId,
      type: body.type,
      gameId: body.type === "GAME" ? body.gameId : null,
      quizId: body.type === "QUIZ" ? body.quizId : null,
      title: title!,
      dueAt: body.dueAt ? new Date(body.dueAt) : null,
      createdById: u.id,
    },
  });
  await enqueue("assignment-created", { assignmentId: a.id });
  res.status(201).json(a);
});

assignmentsRouter.get("/", async (req, res) => {
  const u = me(req);
  if (u.role === "STUDENT") {
    const list = await prisma.assignment.findMany({
      where: { classId: u.classId ?? "__none__", schoolId: u.schoolId },
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      include: { completions: { where: { studentId: u.id } } },
    });
    const games = await prisma.game.findMany({ where: { id: { in: list.flatMap((a) => (a.gameId ? [a.gameId] : [])) } } });
    const attempts = await prisma.quizAttempt.findMany({
      where: { studentId: u.id, assignmentId: { in: list.map((a) => a.id) } },
      orderBy: { createdAt: "desc" },
    });
    return res.json(
      list.map(({ completions, ...a }) => ({
        ...a,
        completed: completions.length > 0,
        game: games.find((g) => g.id === a.gameId) ?? null,
        lastAttempt: attempts.find((t) => t.assignmentId === a.id) ?? null,
      })),
    );
  }
  const list = await prisma.assignment.findMany({
    where: { schoolId: u.schoolId, ...(u.role === "TEACHER" && { createdById: u.id }) },
    orderBy: { createdAt: "desc" },
  });
  // Counted for these assignments only. Prisma's `_count` here grouped every completion in the
  // database before joining (38 ms in the load test, and growing with every school): Phase 3.4.
  const done = await prisma.assignmentCompletion.groupBy({
    by: ["assignmentId"],
    where: { assignmentId: { in: list.map((a) => a.id) } },
    _count: { _all: true },
  });
  const completedBy = new Map(done.map((d) => [d.assignmentId, d._count._all]));
  const classes = await prisma.class.findMany({
    where: { id: { in: [...new Set(list.map((a) => a.classId))] } },
    include: { _count: { select: { students: true } } },
  });
  res.json(
    list.map((a) => {
      const cls = classes.find((c) => c.id === a.classId);
      return { ...a, className: cls?.name, completed: completedBy.get(a.id) ?? 0, students: cls?._count.students ?? 0 };
    }),
  );
});

/** Per-student completion list for one assignment. */
assignmentsRouter.get("/:id/completions", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const u = me(req);
  const a = await prisma.assignment.findFirst({ where: { id: req.params.id, schoolId: u.schoolId } });
  if (!a) throw notFound("Assignment");
  if (u.role === "TEACHER" && a.createdById !== u.id) throw forbidden();
  const [students, done, attempts] = await Promise.all([
    prisma.user.findMany({ where: { classId: a.classId, role: "STUDENT" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.assignmentCompletion.findMany({ where: { assignmentId: a.id } }),
    prisma.quizAttempt.findMany({ where: { assignmentId: a.id }, orderBy: { createdAt: "desc" } }),
  ]);
  res.json(
    students.map((s) => {
      const c = done.find((d) => d.studentId === s.id);
      const t = attempts.find((x) => x.studentId === s.id);
      return { ...s, completedAt: c?.completedAt ?? null, score: t ? `${t.score}/${t.total}` : null };
    }),
  );
});

/** Students mark a game as played. Quizzes complete themselves on submission. */
assignmentsRouter.post("/:id/complete", requireRole("STUDENT"), async (req, res) => {
  const u = me(req);
  const a = await prisma.assignment.findFirst({ where: { id: req.params.id, classId: u.classId ?? "__none__" } });
  if (!a) throw notFound("Assignment");
  if (a.type !== "GAME") throw badRequest("Submit the quiz to complete it");
  await prisma.assignmentCompletion.upsert({
    where: { assignmentId_studentId: { assignmentId: a.id, studentId: u.id } },
    create: { assignmentId: a.id, studentId: u.id },
    update: {},
  });
  res.json({ ok: true });
});

assignmentsRouter.delete("/:id", requireRole("TEACHER", "ADMIN"), async (req, res) => {
  const u = me(req);
  const { count } = await prisma.assignment.deleteMany({
    where: { id: req.params.id, schoolId: u.schoolId, ...(u.role === "TEACHER" && { createdById: u.id }) },
  });
  if (!count) throw notFound("Assignment");
  res.json({ ok: true });
});
