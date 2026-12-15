-- Pages read with OCR (Phase 2.4). Keep Chunk_embedding_hnsw: Prisma does not know about that raw-SQL index
-- and generates a DROP for it, which must be removed from every new migration.
ALTER TABLE "Document" ADD COLUMN     "ocrPages" INTEGER NOT NULL DEFAULT 0;
