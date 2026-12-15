
-- CreateTable
CREATE TABLE "AnswerCache" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "embedding" vector(384) NOT NULL,
    "response" JSONB NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnswerCache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnswerCache_schoolId_subjectId_idx" ON "AnswerCache"("schoolId", "subjectId");

