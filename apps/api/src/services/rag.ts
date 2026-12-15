import { stripInjections } from "./guardrails.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { embed, toVectorLiteral } from "./embeddings.js";

export interface RetrievedChunk {
  id: string;
  text: string;
  page: number;
  documentId: string;
  documentTitle: string;
  score: number; // cosine similarity, 1 = identical
}

/**
 * First relevance gate: below this cosine similarity we skip the LLM entirely.
 * Measured on samples/acids-bases-notes.pdf with multilingual-e5-small:
 *   on-topic English 0.81-0.88, Tamil on-topic 0.82, unrelated 0.70-0.79,
 *   same-subject but not in the notes ("photosynthesis") 0.83.
 * So this gate filters clearly unrelated questions; the second gate is Claude's
 * "answerable" flag (or word overlap in offline mode).
 */
export const MIN_RELEVANCE = 0.8;

export const embedQuery = async (q: string) => (await embed([q], "query"))[0];

/** Vector search restricted to one school's subject (tenant isolation), optionally to one document. */
export async function retrieve(opts: {
  schoolId: string;
  subjectId: string;
  query: string;
  k?: number;
  documentId?: string;
  vector?: number[]; // pass when the query is already embedded
}): Promise<RetrievedChunk[]> {
  const vec = opts.vector ?? (await embedQuery(opts.query));
  const v = toVectorLiteral(vec);
  const docFilter = opts.documentId ? Prisma.sql`AND c."documentId" = ${opts.documentId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<RetrievedChunk[]>`
    SELECT c.id, c.text, c.page, c."documentId", d.title AS "documentTitle",
           1 - (c.embedding <=> ${v}::vector) AS score
    FROM "Chunk" c JOIN "Document" d ON d.id = c."documentId"
    WHERE c."schoolId" = ${opts.schoolId} AND c."subjectId" = ${opts.subjectId}
      AND d.status = 'READY' AND c.embedding IS NOT NULL ${docFilter}
    ORDER BY c.embedding <=> ${v}::vector
    LIMIT ${opts.k ?? 5}`;
  // Second line of defence against prompt injection: also covers documents indexed before ingest
  // started cleaning them (Phase 3.2).
  return rows.map((r) => ({ ...r, text: stripInjections(r.text).text }));
}
