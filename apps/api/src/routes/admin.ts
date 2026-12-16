import { Router } from "express";
import { z } from "zod";
import { asSystem, prisma } from "../db.js";
import { hashPassword, me, requireRole } from "../auth.js";
import { HttpError, badRequest, notFound, parse } from "../http.js";
import { visibleSubjects } from "../scope.js";
import { dueReminders, weeklySummaries } from "../services/notify.js";
import { applyRetention } from "../services/retention.js";
import { env } from "../env.js";
import type { SchoolSettings } from "@eduquest/shared";

/** School structure: classes, subjects, people, teacher-subject links. Admin writes; others read their slice. */
export const adminRouter = Router();
const adminOnly = requireRole("ADMIN");

adminRouter.get("/classes", async (req, res) => {
  const u = me(req);
  const where =
    u.role === "ADMIN"
      ? { schoolId: u.schoolId }
      : u.role === "TEACHER"
        ? { schoolId: u.schoolId, subjects: { some: { teachers: { some: { teacherId: u.id } } } } }
        : { schoolId: u.schoolId, id: u.classId ?? "__none__" };
  const classes = await prisma.class.findMany({
    where,
    orderBy: [{ grade: "asc" }, { name: "asc" }],
    include: { _count: { select: { students: true, subjects: true } } },
  });
  res.json(classes);
});

adminRouter.post("/classes", adminOnly, async (req, res) => {
  const body = parse(
    z.object({ name: z.string().trim().min(1).max(40), grade: z.number().int().min(1).max(12), board: z.enum(["CBSE", "TN"]) }),
    req.body,
  );
  const exists = await prisma.class.findUnique({ where: { schoolId_name: { schoolId: me(req).schoolId, name: body.name } } });
  if (exists) throw new HttpError(409, "A class with this name already exists", "CONFLICT");
  res.status(201).json(await prisma.class.create({ data: { ...body, schoolId: me(req).schoolId } }));
});

adminRouter.delete("/classes/:id", adminOnly, async (req, res) => {
  const classId = req.params.id;
  // School check first: answering "in use" for another school's id would confirm that it exists.
  if (!(await prisma.class.findFirst({ where: { id: classId, schoolId: me(req).schoolId } }))) throw notFound("Class");
  const inUse =
    (await prisma.assignment.count({ where: { classId } })) + (await prisma.subject.count({ where: { classId } }));
  if (inUse) throw new HttpError(409, "This class still has subjects or assignments. Remove those first.", "CONFLICT");
  const { count } = await prisma.class.deleteMany({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!count) throw notFound("Class");
  res.json({ ok: true });
});

adminRouter.get("/subjects", async (req, res) => {
  const subjects = await visibleSubjects(me(req));
  res.json(subjects);
});

adminRouter.post("/subjects", adminOnly, async (req, res) => {
  const body = parse(z.object({ classId: z.string(), name: z.string().trim().min(1).max(60) }), req.body);
  const cls = await prisma.class.findFirst({ where: { id: body.classId, schoolId: me(req).schoolId } });
  if (!cls) throw notFound("Class");
  const dup = await prisma.subject.findUnique({ where: { classId_name: { classId: cls.id, name: body.name } } });
  if (dup) throw new HttpError(409, "This class already has that subject", "CONFLICT");
  res.status(201).json(await prisma.subject.create({ data: { ...body, schoolId: cls.schoolId } }));
});

adminRouter.delete("/subjects/:id", adminOnly, async (req, res) => {
  const subjectId = req.params.id;
  if (!(await prisma.subject.findFirst({ where: { id: subjectId, schoolId: me(req).schoolId } }))) throw notFound("Subject");
  const inUse =
    (await prisma.question.count({ where: { subjectId } })) +
    (await prisma.quiz.count({ where: { subjectId } })) +
    (await prisma.document.count({ where: { subjectId } })) +
    (await prisma.assignment.count({ where: { quizId: { in: (await prisma.quiz.findMany({ where: { subjectId }, select: { id: true } })).map((q) => q.id) } } }));
  // These rows reference the subject by id only, so refuse rather than orphan them.
  if (inUse) throw new HttpError(409, "This subject still has questions, quizzes, documents or assignments. Remove those first.", "CONFLICT");
  const { count } = await prisma.subject.deleteMany({ where: { id: req.params.id, schoolId: me(req).schoolId } });
  if (!count) throw notFound("Subject");
  res.json({ ok: true });
});

adminRouter.get("/users", adminOnly, async (req, res) => {
  const role = z.enum(["TEACHER", "STUDENT", "ADMIN", "PARENT"]).optional().parse(req.query.role);
  const users = await prisma.user.findMany({
    where: { schoolId: me(req).schoolId, ...(role && { role }) },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      classId: true,
      class: { select: { name: true } },
      teaching: { select: { id: true, subject: { select: { id: true, name: true, class: { select: { name: true } } } } } },
      children: { select: { student: { select: { id: true, name: true } } } },
      privacyAcceptedAt: true,
    },
    orderBy: { name: "asc" },
  });
  res.json(users);
});

adminRouter.post("/users", adminOnly, async (req, res) => {
  const body = parse(
    z.object({
      role: z.enum(["TEACHER", "STUDENT", "PARENT"]),
      name: z.string().trim().min(2).max(80),
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(8).max(128),
      classId: z.string().optional(),
      childIds: z.array(z.string()).max(10).optional(), // parents: the students they follow
    }),
    req.body,
  );
  const schoolId = me(req).schoolId;
  if (body.role === "STUDENT") {
    if (!body.classId) throw badRequest("Students need a class");
    if (!(await prisma.class.findFirst({ where: { id: body.classId, schoolId } }))) throw notFound("Class");
  }
  const childIds = body.role === "PARENT" ? [...new Set(body.childIds ?? [])] : [];
  if (body.role === "PARENT") {
    if (!childIds.length) throw badRequest("Pick at least one child for this parent");
    const found = await prisma.user.count({ where: { id: { in: childIds }, schoolId, role: "STUDENT" } });
    if (found !== childIds.length) throw notFound("Student");
  }
  // Emails are unique across schools, and row-level security hides other schools' users, so
  // this check has to look everywhere. It returns only yes/no, never the other account.
  if (await asSystem(() => prisma.user.count({ where: { email: body.email } }))) {
    throw new HttpError(409, "An account with this email already exists", "CONFLICT");
  }
  const user = await prisma.user.create({
    data: {
      schoolId,
      role: body.role,
      name: body.name,
      email: body.email,
      passwordHash: await hashPassword(body.password),
      classId: body.role === "STUDENT" ? body.classId : null,
      children: { create: childIds.map((studentId) => ({ studentId })) },
    },
    select: { id: true, name: true, email: true, role: true, classId: true },
  });
  res.status(201).json(user);
});

/**
 * Corrects a person's details (Phase 3.5): a parent or student may ask the school to fix their name
 * or email, a student who changes section moves class, and someone who forgot their password gets a
 * new one. The role is not changed here.
 */
adminRouter.patch("/users/:id", adminOnly, async (req, res) => {
  const body = parse(
    z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().toLowerCase().email(),
        classId: z.string(),
        // For someone who forgot theirs: a new initial password, and every session of theirs ends.
        password: z.string().min(8).max(128),
      })
      .partial(),
    req.body,
  );
  const schoolId = me(req).schoolId;
  const user = await prisma.user.findFirst({ where: { id: req.params.id, schoolId }, select: { role: true } });
  if (!user) throw notFound("User");
  if (body.classId !== undefined) {
    if (user.role !== "STUDENT") throw badRequest("Only students belong to a class");
    if (!(await prisma.class.findFirst({ where: { id: body.classId, schoolId } }))) throw notFound("Class");
  }
  // A taken email is a unique-constraint error, which the error handler turns into a 409.
  const { password, ...details } = body;
  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: { ...details, ...(password && { passwordHash: await hashPassword(password), tokenVersion: { increment: 1 } }) },
    select: { id: true, name: true, email: true, classId: true },
  });
  if (password) req.log.info({ subject: updated.id }, "password reset by admin");
  res.json(updated);
});

adminRouter.delete("/users/:id", adminOnly, async (req, res) => {
  if (req.params.id === me(req).id) throw badRequest("You cannot delete yourself");
  const { count } = await prisma.user.deleteMany({
    where: { id: req.params.id, schoolId: me(req).schoolId, role: { not: "ADMIN" } },
  });
  if (!count) throw notFound("User");
  res.json({ ok: true });
});

adminRouter.post("/teacher-assignments", adminOnly, async (req, res) => {
  const body = parse(z.object({ teacherId: z.string(), subjectId: z.string() }), req.body);
  const schoolId = me(req).schoolId;
  const teacher = await prisma.user.findFirst({ where: { id: body.teacherId, schoolId, role: "TEACHER" } });
  const subject = await prisma.subject.findFirst({ where: { id: body.subjectId, schoolId } });
  if (!teacher) throw notFound("Teacher");
  if (!subject) throw notFound("Subject");
  const link = await prisma.teacherAssignment.upsert({
    where: { teacherId_subjectId: body },
    create: body,
    update: {},
  });
  res.status(201).json(link);
});

adminRouter.delete("/teacher-assignments/:id", adminOnly, async (req, res) => {
  const { count } = await prisma.teacherAssignment.deleteMany({
    where: { id: req.params.id, subject: { schoolId: me(req).schoolId } },
  });
  if (!count) throw notFound("Teacher assignment");
  res.json({ ok: true });
});

/** Admin dashboard counts. */
adminRouter.get("/stats", adminOnly, async (req, res) => {
  const schoolId = me(req).schoolId;
  const [classes, subjects, teachers, students, documents, questions] = await Promise.all([
    prisma.class.count({ where: { schoolId } }),
    prisma.subject.count({ where: { schoolId } }),
    prisma.user.count({ where: { schoolId, role: "TEACHER" } }),
    prisma.user.count({ where: { schoolId, role: "STUDENT" } }),
    prisma.document.count({ where: { schoolId } }),
    prisma.question.count({ where: { schoolId, status: "APPROVED" } }),
  ]);
  res.json({ classes, subjects, teachers, students, documents, questions });
});

/**
 * Runs a scheduled job now (Phase 2.5). Useful for a demo, and the only way to run them without
 * Redis. Reminders and summaries are deduplicated, so running one twice sends nothing twice.
 */
adminRouter.post("/jobs/:name", adminOnly, async (req, res) => {
  const name = z.enum(["due-reminders", "weekly-summaries", "retention"]).parse(req.params.name);
  const schoolId = me(req).schoolId; // only this school's parents, students and records
  const run = { "due-reminders": dueReminders, "weekly-summaries": weeklySummaries, retention: applyRetention }[name];
  res.json(await run(new Date(), schoolId));
});

/** The school's AI and retention settings (Phase 3.5). */
const settingsSelect = { llmEnabled: true, studentAiEnabled: true, aiDailyTokens: true, aiLogDays: true } as const;
adminRouter.get("/school/settings", adminOnly, async (req, res) => {
  const s: SchoolSettings = await prisma.school.findUniqueOrThrow({ where: { id: me(req).schoolId }, select: settingsSelect });
  res.json({ ...s, defaultDailyTokens: env.AI_DAILY_TOKENS_PER_SCHOOL });
});

adminRouter.patch("/school/settings", adminOnly, async (req, res) => {
  const body = parse(
    z
      .object({
        llmEnabled: z.boolean(),
        studentAiEnabled: z.boolean(),
        aiDailyTokens: z.number().int().min(0).max(10_000_000).nullable(),
        aiLogDays: z.number().int().min(7).max(365),
      })
      .partial(),
    req.body,
  );
  const s: SchoolSettings = await prisma.school.update({ where: { id: me(req).schoolId }, data: body, select: settingsSelect });
  req.log.info({ changed: Object.keys(body) }, "school settings changed");
  res.json({ ...s, defaultDailyTokens: env.AI_DAILY_TOKENS_PER_SCHOOL });
});

/**
 * Everything EduQuest holds about one person, as JSON (Phase 3.5). For a parent's or a student's
 * request to see their data: the school answers it, since the school decides what is collected.
 * The password hash and session version are left out.
 */
adminRouter.get("/users/:id/export", adminOnly, async (req, res) => {
  const user = await prisma.user.findFirst({
    where: { id: req.params.id, schoolId: me(req).schoolId },
    select: {
      id: true, name: true, email: true, role: true, locale: true, emailNotifications: true, createdAt: true,
      privacyVersion: true, privacyAcceptedAt: true,
      class: { select: { name: true, grade: true, board: true } },
      children: { select: { student: { select: { id: true, name: true } } } },
      parents: { select: { parent: { select: { id: true, name: true } } } },
      attempts: { select: { id: true, quizId: true, score: true, total: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      answers: { select: { attemptId: true, questionId: true, chapter: true, selectedIndex: true, isCorrect: true, answeredAt: true }, orderBy: { answeredAt: "asc" } },
      mastery: { select: { subjectId: true, chapter: true, pKnown: true, attempts: true, updatedAt: true } },
      completions: { select: { assignmentId: true, completedAt: true } },
      notifications: { select: { kind: true, values: true, readAt: true, emailedAt: true, createdAt: true } },
      aiTraces: { select: { feature: true, mode: true, input: true, output: true, rating: true, feedbackComment: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      feedback: { select: { kind: true, page: true, message: true, status: true, createdAt: true } },
    },
  });
  if (!user) throw notFound("User");
  req.log.info({ subject: user.id }, "personal data exported");
  res.attachment(`eduquest-data-${user.id}.json`).json({ exportedAt: new Date().toISOString(), ...user });
});
