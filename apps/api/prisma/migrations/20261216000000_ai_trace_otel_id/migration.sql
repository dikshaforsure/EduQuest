-- OpenTelemetry trace id on AI traces (Phase 2.6). Prisma generated a DROP for the raw-SQL
-- Chunk_embedding_hnsw index here too; it was removed, as in earlier migrations.
-- Renamed from 20261215181034_*, which sorted before the migration that creates AiTrace and so
-- broke `migrate deploy` on an empty database (found by the Phase 3.1 integration tests).
-- IF NOT EXISTS keeps it safe on a database that already ran it under the old name.

-- AlterTable
ALTER TABLE "AiTrace" ADD COLUMN IF NOT EXISTS "otelTraceId" TEXT;
