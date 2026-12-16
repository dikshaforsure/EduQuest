// Aligns content in every school, so it reads across schools.
import { systemPrisma as prisma } from "../src/db.js";
import { alignContent, seedOutcomes } from "../src/services/align.js";

/**
 * Seeds learning outcomes and aligns ALL existing games, questions and document chunks
 * to them on both boards. New content is aligned automatically when it is created.
 *   npm run db:align
 */
async function main() {
  console.log(`outcomes: ${await seedOutcomes()}`);

  const games = await prisma.game.findMany();
  console.log(`games: ${await alignContent(games.map((g) => ({ type: "GAME", id: g.id, text: `${g.title}. ${g.chapter}`, subject: g.subject, chapterHint: g.board === "CBSE" ? g.chapter : undefined })))}`);

  const subjects = new Map((await prisma.subject.findMany()).map((s) => [s.id, s.name]));
  const questions = await prisma.question.findMany({ where: { status: { not: "REJECTED" } } });
  console.log(
    `questions: ${await alignContent(questions.map((q) => ({ type: "QUESTION", id: q.id, text: `${q.chapter}. ${q.prompt}`, subject: subjects.get(q.subjectId) ?? "" })))}`,
  );

  const chunks = await prisma.chunk.findMany({ select: { id: true, text: true, subjectId: true } });
  console.log(`chunks: ${await alignContent(chunks.map((c) => ({ type: "CHUNK", id: c.id, text: c.text, subject: subjects.get(c.subjectId) ?? "" })))}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
