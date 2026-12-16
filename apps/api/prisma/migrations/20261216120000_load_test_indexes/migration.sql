-- Phase 3.4: indexes found by the load test (docs/PERFORMANCE.md). Each one replaced a full-table
-- scan that ran on a hot page:
-- the students of a class (class mastery, attention list, completions, notifications);
CREATE INDEX "User_classId_role_idx" ON "User"("classId", "role");
-- one student's recent AI use (attention list, parent's weekly summary);
CREATE INDEX "AiTrace_userId_createdAt_idx" ON "AiTrace"("userId", "createdAt");
-- a teacher's own assignments, newest first.
CREATE INDEX "Assignment_createdById_createdAt_idx" ON "Assignment"("createdById", "createdAt");
