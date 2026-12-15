
-- CreateTable
CREATE TABLE "LearningOutcome" (
    "id" TEXT NOT NULL,
    "board" "Board" NOT NULL,
    "grade" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "chapter" TEXT,
    "topic" TEXT NOT NULL,
    "descriptor" TEXT NOT NULL,

    CONSTRAINT "LearningOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentOutcome" (
    "contentType" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "outcomeId" TEXT NOT NULL,
    "board" "Board" NOT NULL,
    "rank" INTEGER NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "ContentOutcome_pkey" PRIMARY KEY ("contentType","contentId","outcomeId")
);

-- CreateIndex
CREATE INDEX "ContentOutcome_contentType_board_rank_idx" ON "ContentOutcome"("contentType", "board", "rank");

-- AddForeignKey
ALTER TABLE "ContentOutcome" ADD CONSTRAINT "ContentOutcome_outcomeId_fkey" FOREIGN KEY ("outcomeId") REFERENCES "LearningOutcome"("id") ON DELETE CASCADE ON UPDATE CASCADE;

