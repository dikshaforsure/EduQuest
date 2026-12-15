-- OpenTelemetry trace id on AI traces (Phase 2.6). Prisma generated a DROP for the raw-SQL
-- Chunk_embedding_hnsw index here too; it was removed, as in earlier migrations.

-- AlterTable
ALTER TABLE "AiTrace" ADD COLUMN     "otelTraceId" TEXT;
