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
 * Below this similarity we treat the material as "not about this question" and do not call the LLM.
 * e5 models score unrelated text around 0.75-0.8, so the bar sits above that. Tuned on sample PDFs.
 */
export const MIN_RELEVANCE = 0.8;

/** Vector search restricted to one school's subject (tenant isolation), optionally to one document. */
export async function retrieve(opts: {
  schoolId: string;
  subjectId: string;
  query: string;
  k?: number;
  documentId?: string;
}): Promise<RetrievedChunk[]> {
  const [vec] = await embed([opts.query], "query");
  const v = toVectorLiteral(vec);
  const docFilter = opts.documentId ? Prisma.sql`AND c."documentId" = ${opts.documentId}` : Prisma.empty;
  return prisma.$queryRaw<RetrievedChunk[]>`
    SELECT c.id, c.text, c.page, c."documentId", d.title AS "documentTitle",
           1 - (c.embedding <=> ${v}::vector) AS score
    FROM "Chunk" c JOIN "Document" d ON d.id = c."documentId"
    WHERE c."schoolId" = ${opts.schoolId} AND c."subjectId" = ${opts.subjectId}
      AND d.status = 'READY' AND c.embedding IS NOT NULL ${docFilter}
    ORDER BY c.embedding <=> ${v}::vector
    LIMIT ${opts.k ?? 5}`;
}
