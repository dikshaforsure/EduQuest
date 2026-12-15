
-- AlterTable
ALTER TABLE "AiUsage" ADD COLUMN     "latencyMs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "traceId" TEXT;

-- CreateTable
CREATE TABLE "AiTrace" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL DEFAULT '',
    "input" TEXT NOT NULL,
    "output" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'ok',
    "latencyMs" INTEGER NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rating" INTEGER,
    "feedbackComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiTrace_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiTrace_schoolId_createdAt_idx" ON "AiTrace"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "AiUsage_traceId_idx" ON "AiUsage"("traceId");

