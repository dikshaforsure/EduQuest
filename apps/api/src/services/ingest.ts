import { readFile } from "node:fs/promises";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { chunkPages } from "./chunk.js";
import { alignInBackground } from "./align.js";
import { embed, toVectorLiteral } from "./embeddings.js";
import { extractPdfText } from "./pdf.js";

/**
 * PDF -> pages -> chunks -> embeddings -> pgvector.
 * Runs in-process after upload. Phase 2 moves this to a BullMQ worker.
 */
export async function ingestDocument(documentId: string) {
  const doc = await prisma.document.findUniqueOrThrow({ where: { id: documentId } });
  try {
    const pages = await extractPdfText(new Uint8Array(await readFile(doc.filePath)));
    const chunks = chunkPages(pages);
    if (!chunks.length) {
      throw new Error("No readable text found. Scanned PDFs need OCR, which is not supported yet.");
    }
    const vectors = await embed(chunks.map((c) => c.text), "passage");
    await prisma.$transaction(async (tx) => {
      await tx.chunk.deleteMany({ where: { documentId } });
      for (let i = 0; i < chunks.length; i++) {
        await tx.$executeRaw`
          INSERT INTO "Chunk" (id, "documentId", "schoolId", "subjectId", page, text, embedding)
          VALUES (${`${documentId}_${i}`}, ${documentId}, ${doc.schoolId}, ${doc.subjectId},
                  ${chunks[i].page}, ${chunks[i].text}, ${toVectorLiteral(vectors[i])}::vector)`;
      }
      await tx.document.update({ where: { id: documentId }, data: { status: "READY", pages: pages.length, error: null } });
      await tx.answerCache.deleteMany({ where: { subjectId: doc.subjectId } });
    }, { timeout: 120_000 });
    logger.info({ documentId, pages: pages.length, chunks: chunks.length }, "document ingested");
    const subject = await prisma.subject.findUnique({ where: { id: doc.subjectId } });
    alignInBackground(chunks.map((c, i) => ({ type: "CHUNK" as const, id: `${documentId}_${i}`, text: c.text, subject: subject?.name ?? "" })));
  } catch (err) {
    logger.warn({ err, documentId }, "document ingestion failed");
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "FAILED", error: err instanceof Error ? err.message.slice(0, 500) : "Processing failed" },
    });
  }
}
