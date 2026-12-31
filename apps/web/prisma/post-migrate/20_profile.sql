-- =============================================================================
-- 20_profile.sql — Module profils (Teacher, Student, Parent, Direction,
--                  ParentRelation)
--
-- Un seul objet SQL manuel : Teacher → Department (même organisation).
--
--   · Unicité des profils : @@unique([userId, orgId]) natif Prisma. La
--     réintégration d'un profil soft-deleté passe par le pattern RESTORE
--     (réveil de la ligne, deletedAt: null) côté service — jamais par un
--     index partiel : l'historique (cours, présences) doit rester rattaché
--     au même id.
--   · ParentRelation : sans soft delete, @@unique([parentId, studentId])
--     natif suffit ; le délien est un hard delete tracé par AuditLog.
--
-- =============================================================================

-- MODEL: Teacher
-- La table garde sa clé Prisma simple (SetNull) ; celle-ci impose en plus la
-- même organisation. departmentId NULL : non vérifiée (MATCH SIMPLE).
-- Sans ON DELETE : NO ACTION est contrôlé après le SetNull, RESTRICT le bloquerait.
ALTER TABLE "public"."Teacher"
  DROP CONSTRAINT IF EXISTS "teacher_department_same_org";
ALTER TABLE "public"."Teacher"
  ADD CONSTRAINT "teacher_department_same_org"
  FOREIGN KEY ("departmentId", "orgId")
  REFERENCES "public"."Department" ("id", "orgId");
