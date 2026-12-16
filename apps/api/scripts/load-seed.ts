/**
 * Data for the load test (Phase 3.4): `npm run load:seed -w apps/api`.
 *
 * A pilot-sized dataset in its own database (the name must end in _load):
 * 3 schools x 10 classes x 40 students (1,200 students), a teacher and a Science subject per
 * class, 40 approved questions and 8 assigned quizzes per subject, about 6 past attempts per student
 * (about 30,000 answers) with mastery, and the sample notes indexed in every subject for Ask.
 *
 * It also writes load/sessions.json: signed session cookies, so k6 does not have to sign in 1,200
 * times. (The sign-in rate limit would rightly stop that, and sign-in is argon2 work that is not
 * what we are measuring.)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";
import { PRIVACY_VERSION } from "@eduquest/shared";
import { chunkPages } from "../src/services/chunk.js";
import { embed, toVectorLiteral } from "../src/services/embeddings.js";
import { extractPdfText } from "../src/services/pdf.js";

const SCHOOLS = 3;
const CLASSES = 10;
const STUDENTS = 40;
const QUESTIONS = 40;
const QUIZZES = 8;
const QUIZ_SIZE = 5;
const ATTEMPTS = 6;
const CHAPTERS = ["Acids and bases", "Indicators", "Neutralisation", "Salts"];

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.endsWith("_load")) {
  console.error("Refusing: DATABASE_URL must point at a database whose name ends in _load.");
  process.exit(1);
}
const db = new PrismaClient({ datasourceUrl: url });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

// A fixed pseudo-random sequence, so every run builds the same data.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

console.time("seed");
const tables = await db.$queryRaw<{ t: string }[]>`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
await db.$executeRawUnsafe(`TRUNCATE ${tables.map((r) => `"${r.t}"`).join(", ")} CASCADE`);

// The sample notes, embedded once and copied into every subject.
const pdf = await extractPdfText(new Uint8Array(readFileSync(path.join(root, "samples/acids-bases-notes.pdf"))));
const chunks = chunkPages(pdf.pages);
const vectors = await embed(chunks.map((c) => c.text), "passage");

const sessions: { role: string; cookie: string; subjectId?: string; classId?: string; quizIds?: string[]; childId?: string }[] = [];
const cookie = (id: string) => `eq_session=${jwt.sign({ sub: id, v: 0 }, process.env.JWT_SECRET!, { algorithm: "HS256", expiresIn: "1d" })}`;

for (let s = 0; s < SCHOOLS; s++) {
  const school = await db.school.create({ data: { name: `Load School ${s + 1}` } });
  const admin = await db.user.create({ data: { schoolId: school.id, role: "ADMIN", name: `Admin ${s}`, email: `admin${s}@load.test`, passwordHash: "x" } });
  sessions.push({ role: "ADMIN", cookie: cookie(admin.id) });

  for (let c = 0; c < CLASSES; c++) {
    const tag = `${s}-${c}`;
    const cls = await db.class.create({ data: { schoolId: school.id, name: `${6 + (c % 3)}-${String.fromCharCode(65 + c)}`, grade: 6 + (c % 3), board: "CBSE" } });
    const subject = await db.subject.create({ data: { schoolId: school.id, classId: cls.id, name: "Science" } });
    const teacher = await db.user.create({ data: { schoolId: school.id, role: "TEACHER", name: `Teacher ${tag}`, email: `teacher${tag}@load.test`, passwordHash: "x" } });
    await db.teacherAssignment.create({ data: { teacherId: teacher.id, subjectId: subject.id } });

    await db.user.createMany({
      data: Array.from({ length: STUDENTS }, (_, i) => ({
        schoolId: school.id, role: "STUDENT" as const, name: `Student ${tag}-${i}`, email: `student${tag}-${i}@load.test`, passwordHash: "x", classId: cls.id,
      })),
    });
    const students = await db.user.findMany({ where: { classId: cls.id }, select: { id: true }, orderBy: { email: "asc" } });
    const parent = await db.user.create({ data: { schoolId: school.id, role: "PARENT", name: `Parent ${tag}`, email: `parent${tag}@load.test`, passwordHash: "x" } });
    await db.parentLink.create({ data: { parentId: parent.id, studentId: students[0].id } });

    const questions = await db.question.createManyAndReturn({
      data: Array.from({ length: QUESTIONS }, (_, i) => ({
        schoolId: school.id, subjectId: subject.id, chapter: CHAPTERS[i % CHAPTERS.length],
        prompt: `Load question ${tag}-${i}: which of these is an acid?`, options: ["Vinegar", "Soap", "Water", "Salt"],
        correctIndex: 0, explanation: "Vinegar contains acetic acid.", status: "APPROVED" as const, origin: "MANUAL" as const, createdById: teacher.id,
      })),
      select: { id: true, chapter: true },
    });

    const quizIds: string[] = [];
    for (let q = 0; q < QUIZZES; q++) {
      const picked = questions.slice(q * QUIZ_SIZE, q * QUIZ_SIZE + QUIZ_SIZE);
      const quiz = await db.quiz.create({
        data: { schoolId: school.id, subjectId: subject.id, title: `Quiz ${q + 1}`, createdById: teacher.id, questions: { create: picked.map((p, position) => ({ questionId: p.id, position })) } },
      });
      const assignment = await db.assignment.create({
        data: { schoolId: school.id, classId: cls.id, type: "QUIZ", quizId: quiz.id, title: quiz.title, createdById: teacher.id, dueAt: new Date(Date.now() + (q - 4) * 86_400_000) },
      });
      quizIds.push(quiz.id);

      // History: the first ATTEMPTS quizzes have been taken by most of the class.
      if (q >= ATTEMPTS) continue;
      for (const st of students) {
        if (rand() < 0.1) continue;
        const answers = picked.map((p) => ({ p, correct: rand() < 0.65 }));
        const attempt = await db.quizAttempt.create({
          data: { quizId: quiz.id, studentId: st.id, assignmentId: assignment.id, score: answers.filter((a) => a.correct).length, total: answers.length },
        });
        await db.answerEvent.createMany({
          data: answers.map(({ p, correct }) => ({ attemptId: attempt.id, studentId: st.id, questionId: p.id, subjectId: subject.id, chapter: p.chapter, selectedIndex: correct ? 0 : 1, isCorrect: correct })),
        });
        await db.assignmentCompletion.create({ data: { assignmentId: assignment.id, studentId: st.id } });
      }
    }
    for (const st of students) {
      await db.mastery.createMany({
        data: CHAPTERS.map((chapter) => ({ studentId: st.id, subjectId: subject.id, chapter, pKnown: Math.round(rand() * 100) / 100, attempts: Math.floor(rand() * 10) })),
      });
    }

    // Course material for Ask, in this subject.
    const doc = await db.document.create({
      data: { schoolId: school.id, subjectId: subject.id, title: "Acids and bases notes", type: "NOTES", fileKey: `load/${tag}.pdf`, uploadedById: teacher.id, status: "READY", pages: pdf.pages.length },
    });
    for (let i = 0; i < chunks.length; i++) {
      await db.$executeRaw`INSERT INTO "Chunk" (id, "documentId", "schoolId", "subjectId", page, text, embedding)
        VALUES (${`${doc.id}_${i}`}, ${doc.id}, ${school.id}, ${subject.id}, ${chunks[i].page}, ${chunks[i].text}, ${toVectorLiteral(vectors[i])}::vector)`;
    }

    sessions.push({ role: "TEACHER", cookie: cookie(teacher.id), subjectId: subject.id, classId: cls.id });
    sessions.push({ role: "PARENT", cookie: cookie(parent.id), childId: students[0].id });
    for (const st of students) sessions.push({ role: "STUDENT", cookie: cookie(st.id), subjectId: subject.id, quizIds: quizIds.slice(ATTEMPTS) });
  }
  console.log(`school ${s + 1} of ${SCHOOLS} done`);
}

await db.$executeRawUnsafe("ANALYZE");
mkdirSync(path.join(root, "load"), { recursive: true });
// Load-test accounts have accepted the privacy notice, or every request would stop at it (Phase 3.5).
await db.user.updateMany({ data: { privacyVersion: PRIVACY_VERSION, privacyAcceptedAt: new Date() } });
writeFileSync(path.join(root, "load/sessions.json"), JSON.stringify(sessions));
const counts = await db.$queryRaw<{ t: string; n: bigint }[]>`
  SELECT relname AS t, n_live_tup AS n FROM pg_stat_user_tables WHERE relname IN ('User','QuizAttempt','AnswerEvent','Mastery','Chunk') ORDER BY relname`;
console.log(counts.map((c) => `${c.t}: ${c.n}`).join(", "));
console.timeEnd("seed");
await db.$disconnect();
