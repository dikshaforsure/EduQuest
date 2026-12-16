import { Router } from "express";
import { z } from "zod";
import { asSystem, prisma } from "../db.js";
import { hashPassword, me, requireRole } from "../auth.js";
import { HttpError, badRequest, notFound, parse } from "../http.js";
import { visibleSubjects } from "../scope.js";
import { dueReminders, weeklySummaries } from "../services/notify.js";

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
  const name = z.enum(["due-reminders", "weekly-summaries"]).parse(req.params.name);
  const schoolId = me(req).schoolId; // only this school's parents and students
  res.json(name === "due-reminders" ? await dueReminders(new Date(), schoolId) : await weeklySummaries(new Date(), schoolId));
});
