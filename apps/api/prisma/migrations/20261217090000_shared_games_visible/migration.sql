-- The ChemAmaze games are shared by every school and have no schoolId.
-- The Phase 3.3 tenant policy compared "schoolId" = app_school_id(), which is
-- never true for NULL, so no school could see them. This policy lets every
-- school read the shared games. It is for SELECT only: inserts, updates and
-- deletes still go through the tenant policy, so a school can change only its
-- own games and cannot create or alter a shared one.
CREATE POLICY shared_read ON "Game" FOR SELECT USING ("schoolId" IS NULL);
