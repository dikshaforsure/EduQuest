import { prisma } from "../db.js";
import { toVectorLiteral } from "./embeddings.js";

/**
 * Semantic cache for "Ask my syllabus". The question is already embedded for retrieval,
 * so a cache lookup costs one extra vector query and no LLM tokens.
 *
 * Threshold, measured with scripts/measure-cache-threshold.ts (multilingual-e5-small):
 *   rephrasings of the same question     0.977-0.989 (spelling variant "neutralisation/-ization" 0.941)
 *   different questions, same chapter    up to 0.933 ("litmus in an acid" vs "litmus in a base")
 * 0.95 never serves a wrong answer in that set; it misses the spelling variant, which is the safe way to fail.
 * ponytail: sequential scan per subject; add an HNSW index if a subject passes ~50k cached rows.
 */
export const CACHE_MIN_SIMILARITY = 0.95;
const TTL_DAYS = 7;

export async function cachedAnswer<T>(schoolId: string, subjectId: string, vector: number[]): Promise<{ response: T; similarity: number } | null> {
  const since = new Date(Date.now() - TTL_DAYS * 86_400_000);
  const [hit] = await prisma.$queryRaw<{ id: string; response: T; similarity: number }[]>`
    SELECT id, response, 1 - (embedding <=> ${toVectorLiteral(vector)}::vector) AS similarity
    FROM "AnswerCache"
    WHERE "schoolId" = ${schoolId} AND "subjectId" = ${subjectId} AND "createdAt" >= ${since}
    ORDER BY embedding <=> ${toVectorLiteral(vector)}::vector
    LIMIT 1`;
  if (!hit || hit.similarity < CACHE_MIN_SIMILARITY) return null;
  await prisma.answerCache.update({ where: { id: hit.id }, data: { hits: { increment: 1 } } });
  return { response: hit.response, similarity: hit.similarity };
}

export async function storeAnswer(schoolId: string, subjectId: string, question: string, vector: number[], response: unknown) {
  await prisma.$executeRaw`
    INSERT INTO "AnswerCache" (id, "schoolId", "subjectId", question, embedding, response)
    VALUES (gen_random_uuid()::text, ${schoolId}, ${subjectId}, ${question}, ${toVectorLiteral(vector)}::vector, ${JSON.stringify(response)}::jsonb)`;
}

/** Answers depend on the subject's documents, so any document change clears that subject's cache. */
export const clearAnswerCache = (subjectId: string) => prisma.answerCache.deleteMany({ where: { subjectId } });
