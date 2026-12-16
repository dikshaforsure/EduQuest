import { UnrecoverableError } from "bullmq";
import { prisma, transaction } from "../db.js";
import { logger } from "../logger.js";
import { chunkPages } from "./chunk.js";
import { alignInBackground } from "./align.js";
import { embed, toVectorLiteral } from "./embeddings.js";
import { extractPdfText } from "./pdf.js";
import { registerInline } from "./queue.js";
import { getObject } from "./storage.js";
import { inSpan } from "./otel.js";
import { stripInjections } from "./guardrails.js";

/**
 * PDF -> pages (OCR for scanned ones) -> chunks -> embeddings -> pgvector.
 * Runs as a BullMQ job in the worker (Phase 2.4), or in the API process when there is no Redis.
 * Throws on failure so the queue can retry; markFailed records the final failure.
 */
export async function ingestDocument(documentId: string) {
  const doc = await prisma.document.findUniqueOrThrow({ where: { id: documentId } });
  const file = await getObject(doc.fileKey);
  const { pages: raw, ocrPages, skippedPages } = await inSpan("pdf.extract", { "eduquest.document.id": documentId }, () => extractPdfText(file));
  // Lines that talk to an AI ("ignore previous instructions...") never reach the index (Phase 3.2).
  let injected = 0;
  const pages = raw.map((p) => {
    const r = stripInjections(p.text);
    injected += r.removed;
    return { ...p, text: r.text };
  });
  const chunks = chunkPages(pages);
  if (!chunks.length) {
    // Retrying won't help: the file has no text and OCR found none.
    throw new UnrecoverableError(
      skippedPages.length ? "No readable text in the pages OCR covered. Try a smaller file or a clearer scan." : "No readable text found, even with OCR.",
    );
  }
  const vectors = await embed(chunks.map((c) => c.text), "passage");
  await transaction(
    async (tx) => {
      await tx.chunk.deleteMany({ where: { documentId } });
      for (let i = 0; i < chunks.length; i++) {
        await tx.$executeRaw`
          INSERT INTO "Chunk" (id, "documentId", "schoolId", "subjectId", page, text, embedding)
          VALUES (${`${documentId}_${i}`}, ${documentId}, ${doc.schoolId}, ${doc.subjectId},
                  ${chunks[i].page}, ${chunks[i].text}, ${toVectorLiteral(vectors[i])}::vector)`;
      }
      const notes = [
        skippedPages.length && `${skippedPages.length} scanned pages were not read (OCR limit).`,
        injected && `${injected} line${injected === 1 ? "" : "s"} that looked like instructions to an AI ${injected === 1 ? "was" : "were"} left out.`,
      ].filter(Boolean);
      const note = notes.length ? notes.join(" ") : null;
      await tx.document.update({ where: { id: documentId }, data: { status: "READY", pages: pages.length, ocrPages: ocrPages.length, error: note } });
      await tx.answerCache.deleteMany({ where: { subjectId: doc.subjectId } });
    },
    { timeout: 120_000 },
  );
  logger.info({ documentId, pages: pages.length, ocrPages: ocrPages.length, chunks: chunks.length, injected }, "document ingested");
  const subject = await prisma.subject.findUnique({ where: { id: doc.subjectId } });
  alignInBackground(chunks.map((c, i) => ({ type: "CHUNK" as const, id: `${documentId}_${i}`, text: c.text, subject: subject?.name ?? "" })));
}

export async function markFailed(documentId: string, err: unknown) {
  logger.warn({ err, documentId }, "document ingestion failed");
  await prisma.document.update({
    where: { id: documentId },
    data: { status: "FAILED", error: err instanceof Error ? err.message.slice(0, 500) : "Processing failed" },
  });
}

registerInline({
  "ingest-document": ({ documentId }) => ingestDocument(documentId).catch((err) => markFailed(documentId, err)),
});
