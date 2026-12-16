import jwt from "jsonwebtoken";
import request from "supertest";
import { PRIVACY_VERSION, type Role } from "@eduquest/shared";
import { createApp } from "../../src/app.js";
import { PrismaClient } from "@prisma/client";
import { COOKIE, hashPassword } from "../../src/auth.js";
// Test setup and assertions look across schools, as the system. The app itself uses the scoped client.
import { systemPrisma as prisma } from "../../src/db.js";

export { prisma };
/** The database owner, for what the app role may not do (TRUNCATE, reading pg_class). */
export const owner = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
export const app = createApp();
export const PASSWORD = "integration-pass-1";

/** Empties every table, so each test file starts from nothing. Faster than re-running migrations. */
export async function resetDb() {
  const rows = await owner.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await owner.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

/** A session cookie for a user, signed the same way the API signs one at login (tokenVersion 0). */
export const cookieFor = (userId: string, v = 0) =>
  `${COOKIE}=${jwt.sign({ sub: userId, v }, process.env.JWT_SECRET!, { algorithm: "HS256", expiresIn: "1h" })}`;

type Method = "get" | "post" | "patch" | "put" | "delete";
/** Supertest calls made as a given user: as(teacher).get("/api/subjects"). */
export function as(user: { id: string } | null) {
  const call = (m: Method) => (url: string) => {
    const r = request(app)[m](url);
    return user ? r.set("Cookie", cookieFor(user.id)) : r;
  };
  return { get: call("get"), post: call("post"), patch: call("patch"), put: call("put"), delete: call("delete") };
}

let hash: string | undefined;
async function user(schoolId: string, role: Role, email: string, extra: { classId?: string } = {}) {
  hash ??= await hashPassword(PASSWORD);
  // Test users have accepted the privacy notice; tests of the notice itself clear it (Phase 3.5).
  return prisma.user.create({ data: { schoolId, role, name: `${role.toLowerCase()} ${email}`, email, passwordHash: hash, privacyVersion: PRIVACY_VERSION, ...extra } });
}

/**
 * One school with a class, two subjects, and one user per role. The teacher teaches only the
 * first subject (`subject`), so `otherSubject` is in the same school but not theirs.
 * Two of these (A and B) are what the cross-tenant tests use.
 */
export async function makeSchool(tag: string) {
  const school = await prisma.school.create({ data: { name: `School ${tag}` } });
  const cls = await prisma.class.create({ data: { schoolId: school.id, name: "7-A", grade: 7, board: "CBSE" } });
  const otherClass = await prisma.class.create({ data: { schoolId: school.id, name: "8-B", grade: 8, board: "CBSE" } });
  const subject = await prisma.subject.create({ data: { schoolId: school.id, classId: cls.id, name: "Science" } });
  const otherSubject = await prisma.subject.create({ data: { schoolId: school.id, classId: otherClass.id, name: "Maths" } });
  const admin = await user(school.id, "ADMIN", `admin@${tag}.test`);
  const teacher = await user(school.id, "TEACHER", `teacher@${tag}.test`);
  const student = await user(school.id, "STUDENT", `student@${tag}.test`, { classId: cls.id });
  const student2 = await user(school.id, "STUDENT", `student2@${tag}.test`, { classId: cls.id });
  const otherStudent = await user(school.id, "STUDENT", `other@${tag}.test`, { classId: otherClass.id });
  const parent = await user(school.id, "PARENT", `parent@${tag}.test`);
  await prisma.parentLink.create({ data: { parentId: parent.id, studentId: student.id } });
  await prisma.teacherAssignment.create({ data: { teacherId: teacher.id, subjectId: subject.id } });
  return { school, cls, otherClass, subject, otherSubject, admin, teacher, student, student2, otherStudent, parent };
}
export type School = Awaited<ReturnType<typeof makeSchool>>;

/** An approved question in a subject, written directly (the API path is tested separately). */
export function makeQuestion(s: School, n = 1, subjectId = s.subject.id) {
  return prisma.question.create({
    data: {
      schoolId: s.school.id,
      subjectId,
      chapter: "Acids and bases",
      prompt: `Question number ${n}: which of these is an acid?`,
      options: ["Vinegar", "Soap", "Water", "Salt"],
      correctIndex: 0,
      explanation: "Vinegar contains acetic acid.",
      status: "APPROVED",
      origin: "MANUAL",
      createdById: s.teacher.id,
    },
  });
}

/** A quiz of n approved questions, assigned to the school's class. */
export async function makeAssignedQuiz(s: School, n = 2) {
  const qs = [];
  for (let i = 1; i <= n; i++) qs.push(await makeQuestion(s, i));
  const quiz = await prisma.quiz.create({
    data: {
      schoolId: s.school.id,
      subjectId: s.subject.id,
      title: "Acids quiz",
      createdById: s.teacher.id,
      questions: { create: qs.map((q, position) => ({ questionId: q.id, position })) },
    },
  });
  const assignment = await prisma.assignment.create({
    data: { schoolId: s.school.id, classId: s.cls.id, type: "QUIZ", quizId: quiz.id, title: quiz.title, createdById: s.teacher.id },
  });
  return { quiz, questions: qs, assignment };
}
