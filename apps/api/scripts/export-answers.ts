/**
 * Export first-attempt answer sequences for training DKT on EduQuest data (Phase 2.2).
 *
 *   npm run ml:export -w apps/api            -> apps/ml/data/eduquest-answers.json
 *
 * Pseudonymous: students become array positions; no ids, names, emails, schools or question text
 * leave the database. Skills are `subjectId::chapter`, the keys the API sends to the ML service.
 * The output lands in apps/ml/data/, which is gitignored.
 */
import { mkdirSync, writeFileSync } from "node:fs";
// A whole-database export for model training, so it reads across schools.
import { systemPrisma as prisma } from "../src/db.js";
import { skillKey } from "../src/services/ml.js";

const attempts = await prisma.quizAttempt.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, quizId: true, studentId: true } });
const first = new Map<string, string>();
for (const a of attempts) {
  const k = `${a.studentId}:${a.quizId}`;
  if (!first.has(k)) first.set(k, a.id);
}
const events = await prisma.answerEvent.findMany({
  where: { attemptId: { in: [...first.values()] } },
  orderBy: [{ studentId: "asc" }, { answeredAt: "asc" }, { id: "asc" }],
  select: { studentId: true, subjectId: true, chapter: true, isCorrect: true },
});
const byStudent = new Map<string, { skill: string; correct: boolean }[]>();
for (const e of events) {
  const list = byStudent.get(e.studentId) ?? [];
  list.push({ skill: skillKey(e.subjectId, e.chapter), correct: e.isCorrect });
  byStudent.set(e.studentId, list);
}
const out = new URL("../../ml/data/eduquest-answers.json", import.meta.url);
mkdirSync(new URL(".", out), { recursive: true });
writeFileSync(out, JSON.stringify({ exportedAt: new Date().toISOString(), students: [...byStudent.values()].map((events) => ({ events })) }));
console.log(`Exported ${byStudent.size} students, ${events.length} answers, ${new Set(events.map((e) => skillKey(e.subjectId, e.chapter))).size} skills`);
await prisma.$disconnect();
