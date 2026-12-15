import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import { PrismaClient } from "@prisma/client";

/**
 * DEV/DEMO ONLY. IRT needs dozens of students per question; the demo school has three.
 * This creates a clearly labelled simulated class ("7-SIM", "Sim Student NN") whose answers
 * to the approved questions of one subject are drawn from a 2PL model with KNOWN parameters,
 * so calibration can be demonstrated and checked against the truth it should recover.
 *
 *   npm run db:simulate -- "<subject id>" [students=80]
 *
 * Re-running replaces the previous simulated answers. Simulated students cannot log in
 * (random password) and get no Mastery rows, so real dashboards are untouched.
 */
const prisma = new PrismaClient();

const [subjectId, studentsArg = "80"] = process.argv.slice(2);
const STUDENTS = Number(studentsArg);

let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const normal = () => Math.sqrt(-2 * Math.log(rand() || 1e-12)) * Math.cos(2 * Math.PI * rand());

async function main() {
  if (!subjectId || !Number.isInteger(STUDENTS) || STUDENTS < 1 || STUDENTS > 500) {
    throw new Error('usage: npm run db:simulate -- "<subject id>" [students 1-500]');
  }
  const subject = await prisma.subject.findUniqueOrThrow({ where: { id: subjectId }, include: { class: true } });
  const questions = await prisma.question.findMany({
    where: { subjectId, status: "APPROVED" },
    orderBy: { createdAt: "asc" },
  });
  if (questions.length < 2) throw new Error("Need at least 2 approved questions in this subject");

  // Known truth: difficulties spread from easy to hard; the last question discriminates poorly.
  const truth = questions.map((q, i) => ({
    q,
    b: -1.5 + (3 * i) / Math.max(1, questions.length - 1),
    a: i === questions.length - 1 ? 0.2 : 1.4,
  }));

  const cls = await prisma.class.upsert({
    where: { schoolId_name: { schoolId: subject.schoolId, name: "7-SIM" } },
    create: { schoolId: subject.schoolId, name: "7-SIM", grade: subject.class.grade, board: subject.class.board },
    update: {},
  });
  const oldStudents = await prisma.user.findMany({ where: { classId: cls.id }, select: { id: true } });
  await prisma.quizAttempt.deleteMany({ where: { studentId: { in: oldStudents.map((s) => s.id) } } });

  const quizTitle = `[SIM] Calibration set: ${subject.name}`;
  const quiz =
    (await prisma.quiz.findFirst({ where: { subjectId, title: quizTitle } })) ??
    (await prisma.quiz.create({
      data: {
        schoolId: subject.schoolId,
        subjectId,
        title: quizTitle,
        createdById: questions[0].createdById,
        questions: { create: questions.map((q, position) => ({ questionId: q.id, position })) },
      },
    }));

  const passwordHash = await argon2.hash(randomBytes(24).toString("hex"));
  for (let s = 1; s <= STUDENTS; s++) {
    const tag = String(s).padStart(2, "0");
    const email = `sim${tag}.${cls.id}@sim.invalid`;
    const student = await prisma.user.upsert({
      where: { email },
      create: { schoolId: subject.schoolId, role: "STUDENT", name: `Sim Student ${tag}`, email, passwordHash, classId: cls.id },
      update: {},
    });
    const theta = normal();
    const answers = truth.map(({ q, a, b }) => {
      const correct = rand() < 1 / (1 + Math.exp(-a * (theta - b)));
      const wrong = [...q.options.keys()].filter((k) => k !== q.correctIndex);
      return {
        studentId: student.id,
        questionId: q.id,
        subjectId,
        chapter: q.chapter,
        selectedIndex: correct ? q.correctIndex : wrong[Math.floor(rand() * wrong.length)],
        isCorrect: correct,
      };
    });
    await prisma.quizAttempt.create({
      data: {
        quizId: quiz.id,
        studentId: student.id,
        score: answers.filter((x) => x.isCorrect).length,
        total: answers.length,
        answers: { create: answers.map(({ studentId: _s, ...rest }) => ({ ...rest, studentId: student.id })) },
      },
    });
  }

  console.log(`Simulated ${STUDENTS} students in class 7-SIM answering ${questions.length} questions of ${subject.name} (${subject.class.name}).`);
  console.log("True parameters (compare with the Question Quality page after calibrating):");
  console.table(truth.map(({ q, a, b }) => ({ question: q.prompt.slice(0, 50), a, b: Number(b.toFixed(2)) })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
