-- Phase 3.5: privacy and pilot.

-- Per-school AI policy and AI log retention. The CHECKs hold even if the API's validation is bypassed.
ALTER TABLE "School" ADD COLUMN "aiDailyTokens" INTEGER,
ADD COLUMN "aiLogDays" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN "llmEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "studentAiEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "School" ADD CONSTRAINT "School_aiLogDays_range" CHECK ("aiLogDays" BETWEEN 7 AND 365);
ALTER TABLE "School" ADD CONSTRAINT "School_aiDailyTokens_range" CHECK ("aiDailyTokens" IS NULL OR "aiDailyTokens" BETWEEN 0 AND 10000000);

-- Which privacy notice each user accepted.
ALTER TABLE "User" ADD COLUMN "privacyAcceptedAt" TIMESTAMP(3),
ADD COLUMN "privacyVersion" TEXT;

-- Pilot feedback.
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "kind" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Feedback_kind_check" CHECK ("kind" IN ('problem', 'idea', 'praise')),
    CONSTRAINT "Feedback_status_check" CHECK ("status" IN ('new', 'seen', 'done'))
);
CREATE INDEX "Feedback_schoolId_createdAt_idx" ON "Feedback"("schoolId", "createdAt");
CREATE INDEX "Feedback_userId_idx" ON "Feedback"("userId");
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Feedback" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Feedback" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());

-- Until now these tables held a user id with no foreign key, so deleting a student left their
-- answers, mastery and AI questions behind. Remove what earlier deletions left, then let the
-- database cascade from now on.
DELETE FROM "AnswerEvent" e WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = e."studentId");
DELETE FROM "QuizAttempt" a WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = a."studentId");
DELETE FROM "Mastery" m WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = m."studentId");
DELETE FROM "AssignmentCompletion" c WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = c."studentId");
DELETE FROM "AiTrace" t WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = t."userId");

-- The cascade looks rows up by user, so each needs an index that starts with the user id.
CREATE INDEX "AssignmentCompletion_studentId_idx" ON "AssignmentCompletion"("studentId");
ALTER TABLE "AssignmentCompletion" ADD CONSTRAINT "AssignmentCompletion_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnswerEvent" ADD CONSTRAINT "AnswerEvent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Mastery" ADD CONSTRAINT "Mastery_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiTrace" ADD CONSTRAINT "AiTrace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
