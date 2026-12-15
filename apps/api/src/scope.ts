import { prisma } from "./db.js";
import { forbidden, notFound } from "./http.js";
import type { AuthUser } from "./auth.js";

/**
 * Who may use a subject:
 * - admin: any subject in their school
 * - teacher: subjects they are assigned to
 * - student: subjects of their own class
 */
export async function assertSubjectAccess(user: AuthUser, subjectId: string) {
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, schoolId: user.schoolId },
    include: { class: true },
  });
  if (!subject) throw notFound("Subject");
  if (user.role === "TEACHER") {
    const link = await prisma.teacherAssignment.findUnique({
      where: { teacherId_subjectId: { teacherId: user.id, subjectId } },
    });
    if (!link) throw forbidden("You do not teach this subject");
  }
  if (user.role === "STUDENT" && subject.classId !== user.classId) {
    throw forbidden("This subject is not in your class");
  }
  return subject;
}

/** Subjects visible to the user, with their class. */
export function visibleSubjects(user: AuthUser) {
  if (user.role === "ADMIN") {
    return prisma.subject.findMany({ where: { schoolId: user.schoolId }, include: { class: true }, orderBy: { name: "asc" } });
  }
  if (user.role === "TEACHER") {
    return prisma.subject.findMany({
      where: { schoolId: user.schoolId, teachers: { some: { teacherId: user.id } } },
      include: { class: true },
      orderBy: { name: "asc" },
    });
  }
  return prisma.subject.findMany({
    where: { schoolId: user.schoolId, classId: user.classId ?? "__none__" },
    include: { class: true },
    orderBy: { name: "asc" },
  });
}

/** Teacher may assign work to a class only if they teach a subject in it. */
export async function assertTeachesClass(user: AuthUser, classId: string) {
  const link = await prisma.teacherAssignment.findFirst({
    where: { teacherId: user.id, subject: { classId, schoolId: user.schoolId } },
  });
  if (!link) throw forbidden("You do not teach this class");
}
