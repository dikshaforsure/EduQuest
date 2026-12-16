-- Phase 3.3: row-level security. A second wall between schools, behind the schoolId filters in
-- the route code. The API sets app.school_id (or app.bypass_rls for sign-in, cross-school jobs and
-- scripts) per transaction; see apps/api/src/db.ts. With neither set, every policy returns no rows.
--
-- RLS does not apply to superusers, to roles with BYPASSRLS, or to a table's owner. So the API
-- connects as eduquest_app, which is none of those; migrations and the seed keep using the owner.
-- The role is created here without a password and cannot log in until an operator runs
-- `npm run db:app-role -w apps/api` (or sets one by hand), so no password lives in this file.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eduquest_app') THEN
    CREATE ROLE eduquest_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO eduquest_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO eduquest_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO eduquest_app;
REVOKE ALL ON "_prisma_migrations" FROM eduquest_app;
-- Tables added by later migrations get the same grants (RLS must still be enabled on each one;
-- a test checks that every school-owned table has it).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO eduquest_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO eduquest_app;

-- The current tenant. NULL when unset, so "schoolId" = app_school_id() is never true by accident.
CREATE OR REPLACE FUNCTION app_school_id() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.school_id', true), '') $$;
CREATE OR REPLACE FUNCTION app_bypass_rls() RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT coalesce(current_setting('app.bypass_rls', true), '') = 'on' $$;

-- Tables with a schoolId column.
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "User" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Class" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Class" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Subject" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Subject" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Game" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Game" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Question" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Question" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Quiz" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Quiz" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Assignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Assignment" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Document" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Document" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "Chunk" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Chunk" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "AiUsage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AiUsage" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "AiTrace" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AiTrace" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());
ALTER TABLE "AnswerCache" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AnswerCache" USING (app_bypass_rls() OR "schoolId" = app_school_id()) WITH CHECK (app_bypass_rls() OR "schoolId" = app_school_id());

-- The school itself.
ALTER TABLE "School" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "School" USING (app_bypass_rls() OR "id" = app_school_id()) WITH CHECK (app_bypass_rls() OR "id" = app_school_id());

-- Tables that belong to a school through a user. The User policy applies inside the EXISTS, so
-- these rows are visible only if their user is.
ALTER TABLE "TeacherAssignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "TeacherAssignment" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "TeacherAssignment"."teacherId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "TeacherAssignment"."teacherId"));
ALTER TABLE "AssignmentCompletion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AssignmentCompletion" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "AssignmentCompletion"."studentId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "AssignmentCompletion"."studentId"));
ALTER TABLE "QuizAttempt" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "QuizAttempt" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "QuizAttempt"."studentId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "QuizAttempt"."studentId"));
ALTER TABLE "AnswerEvent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AnswerEvent" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "AnswerEvent"."studentId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "AnswerEvent"."studentId"));
ALTER TABLE "Mastery" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Mastery" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "Mastery"."studentId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "Mastery"."studentId"));
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Notification" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "Notification"."userId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "Notification"."userId"));
ALTER TABLE "ParentLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "ParentLink" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "ParentLink"."parentId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "User" u WHERE u.id = "ParentLink"."parentId"));

-- Through a quiz.
ALTER TABLE "QuizQuestion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "QuizQuestion" USING (app_bypass_rls() OR EXISTS (SELECT 1 FROM "Quiz" q WHERE q.id = "QuizQuestion"."quizId")) WITH CHECK (app_bypass_rls() OR EXISTS (SELECT 1 FROM "Quiz" q WHERE q.id = "QuizQuestion"."quizId"));

-- Not covered on purpose: LearningOutcome (the shared NCERT outcome list, the same for every
-- school) and ContentOutcome (links content ids to those outcomes; no school data in it).
