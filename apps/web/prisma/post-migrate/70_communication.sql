-- =============================================================================
-- 70_communication.sql — Module communication (Channel, ChannelMember)
--
-- Auto-provisioning du chat, entièrement en base : les channels ORG/CLASS/
-- GROUP et leurs memberships se créent automatiquement quand les entités
-- métier apparaissent — l'applicatif ne crée JAMAIS ces channels lui-même.
--   · UserOrganization créé  → membership du channel ORG (créé au besoin)
--   · Class créée            → channel CLASS
--   · Group créé             → channel GROUP
--   · StudentEnrollment créé → membership du channel CLASS de la classe
--   · StudentGroup créé      → membership du channel GROUP du groupe
--   · Schedule créé          → l'enseignant devient OWNER du channel CLASS
--                              (et GROUP si la séance vise un groupe)
--
-- Départs : les memberships se retirent aussi en base.
--   · StudentGroup supprimé              → retrait du channel GROUP
--   · StudentEnrollment clôturé (endedAt) → retrait des channels CLASS + GROUP
--   · StudentEnrollment rouvert          → réajout aux channels CLASS + GROUP
-- Retirer un ChannelMember supprime son lastReadAt / mutedAt ; les messages
-- restent (Message ne dépend pas de ChannelMember). Les OWNER (enseignants)
-- ne sont jamais retirés par ces triggers.
--
-- Nommage : Channel.name reçoit le nom réel de la cible (Organization, Class,
-- Group) à la création, jamais un identifiant technique. Un renommage de la
-- cible se propage au channel UNIQUEMENT si le channel porte encore l'ancien
-- nom de la cible : un nom écrit à la main détache le channel de la cible
-- (décision de l'utilisateur, jamais écrasée). Les DM et les channels sans
-- cible ne sont jamais touchés.
--
-- Archivage : le deletedAt d'une Class / d'un Group est recopié sur son
-- channel (et effacé à la restauration). Sans cela les helpers, qui ignorent
-- les channels archivés, en recréeraient un second au prochain ajout.
--
-- Les helpers chat_get_*_channel_id sont des GET-OR-CREATE idempotents ;
-- les @@unique Prisma ne bornent pas les channels ORG (classId/groupId NULL),
-- d'où le ORDER BY createdAt LIMIT 1 qui absorbe un éventuel doublon.
-- Memberships en ON CONFLICT DO NOTHING : réinscription sans erreur.
--
-- Dépendances : tables des modules tenant (UserOrganization, Teacher),
-- academic (Class, Group, StudentEnrollment, StudentGroup) et schedule
-- (Schedule) — créées par Prisma, donc déjà présentes quel que soit l'ordre
-- des fichiers post-migrate.
-- =============================================================================

-- Un resourceId n'a de sens qu'avec son resourceType (l'inverse est permis :
-- anciennes notifications typées sans cible retrouvable).
ALTER TABLE "public"."Notification"
  DROP CONSTRAINT IF EXISTS "notification_resource_id_needs_type";
ALTER TABLE "public"."Notification"
  ADD CONSTRAINT "notification_resource_id_needs_type"
  CHECK ("resourceId" IS NULL OR "resourceType" IS NOT NULL);

-- Badge + liste des non lues : ne contient que les non lues, reste minuscule.
CREATE INDEX IF NOT EXISTS "notification_unread_idx"
  ON "public"."Notification" ("userId", "createdAt" DESC)
  WHERE "read" = false;
  
-- ─── Fonctions (helpers get-or-create) ───────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."chat_get_org_channel_id"(p_org_id UUID)
RETURNS UUID AS $$
DECLARE
  v_channel_id UUID;
  v_name TEXT;
BEGIN
  SELECT c.id
  INTO v_channel_id
  FROM "public"."Channel" c
  WHERE c."orgId" = p_org_id
    AND c.type = 'ORG'::"public"."ChannelType"
    AND c."classId" IS NULL
    AND c."groupId" IS NULL
    AND c."deletedAt" IS NULL
  ORDER BY c."createdAt" ASC
  LIMIT 1;

  IF v_channel_id IS NULL THEN
    -- Nom réel de l'organisation.
    SELECT o."name" INTO v_name
    FROM "public"."Organization" o
    WHERE o.id = p_org_id;

    INSERT INTO "public"."Channel" (
      id, type, name, "isPrivate", "orgId", "classId", "groupId"
    ) VALUES (
      gen_random_uuid(),
      'ORG'::"public"."ChannelType",
      v_name,
      false,
      p_org_id,
      NULL,
      NULL
    )
    RETURNING id INTO v_channel_id;
  END IF;

  RETURN v_channel_id;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."chat_get_class_channel_id"(p_class_id UUID)
RETURNS UUID AS $$
DECLARE
  v_channel_id UUID;
  v_org_id UUID;
  v_name TEXT;
BEGIN
  -- Même requête pour l'orgId et le nom de la classe : aucune jointure en plus.
  SELECT pt."orgId", c."name"
  INTO v_org_id, v_name
  FROM "public"."Class" c
  JOIN "public"."ProgramTrack" pt ON pt.id = c."programTrackId"
  WHERE c.id = p_class_id;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Class % has no orgId through ProgramTrack', p_class_id;
  END IF;

  SELECT ch.id
  INTO v_channel_id
  FROM "public"."Channel" ch
  WHERE ch."classId" = p_class_id
    AND ch.type = 'CLASS'::"public"."ChannelType"
    AND ch."deletedAt" IS NULL
  ORDER BY ch."createdAt" ASC
  LIMIT 1;

  IF v_channel_id IS NULL THEN
    INSERT INTO "public"."Channel" (
      id, type, name, "isPrivate", "orgId", "classId", "groupId"
    ) VALUES (
      gen_random_uuid(),
      'CLASS'::"public"."ChannelType",
      v_name,
      false,
      v_org_id,
      p_class_id,
      NULL
    )
    RETURNING id INTO v_channel_id;
  END IF;

  RETURN v_channel_id;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."chat_get_group_channel_id"(p_group_id UUID)
RETURNS UUID AS $$
DECLARE
  v_channel_id UUID;
  v_org_id UUID;
  v_name TEXT;
BEGIN
  -- Même requête pour l'orgId et le nom du groupe : aucune jointure en plus.
  SELECT pt."orgId", g."name"
  INTO v_org_id, v_name
  FROM "public"."Group" g
  JOIN "public"."Class" c ON c.id = g."classId"
  JOIN "public"."ProgramTrack" pt ON pt.id = c."programTrackId"
  WHERE g.id = p_group_id;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Group % has no orgId through Class/ProgramTrack', p_group_id;
  END IF;

  SELECT ch.id
  INTO v_channel_id
  FROM "public"."Channel" ch
  WHERE ch."groupId" = p_group_id
    AND ch.type = 'GROUP'::"public"."ChannelType"
    AND ch."deletedAt" IS NULL
  ORDER BY ch."createdAt" ASC
  LIMIT 1;

  IF v_channel_id IS NULL THEN
    INSERT INTO "public"."Channel" (
      id, type, name, "isPrivate", "orgId", "classId", "groupId"
    ) VALUES (
      gen_random_uuid(),
      'GROUP'::"public"."ChannelType",
      v_name,
      false,
      v_org_id,
      NULL,
      p_group_id
    )
    RETURNING id INTO v_channel_id;
  END IF;

  RETURN v_channel_id;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- ─── Fonctions (trigger handlers) ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_user_organization_ins"()
RETURNS TRIGGER AS $$
DECLARE
  v_org_channel_id UUID;
BEGIN
  v_org_channel_id := "public"."chat_get_org_channel_id"(NEW."orgId");

  INSERT INTO "public"."ChannelMember" (
    id, "userId", "channelId", role
  ) VALUES (
    gen_random_uuid(),
    NEW."userId",
    v_org_channel_id,
    'MEMBER'::"public"."ParticipantRole"
  )
  ON CONFLICT ("channelId", "userId") DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_class_ins"()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM "public"."chat_get_class_channel_id"(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_group_ins"()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."classId" IS NOT NULL THEN
    PERFORM "public"."chat_get_group_channel_id"(NEW.id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_student_enrollment_ins"()
RETURNS TRIGGER AS $$
DECLARE
  v_user_id UUID;
  v_class_channel_id UUID;
BEGIN
  SELECT s."userId" INTO v_user_id
  FROM "public"."Student" s
  WHERE s.id = NEW."studentId";

  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_class_channel_id := "public"."chat_get_class_channel_id"(NEW."classId");

  INSERT INTO "public"."ChannelMember" (
    id, "userId", "channelId", role
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_class_channel_id,
    'MEMBER'::"public"."ParticipantRole"
  )
  ON CONFLICT ("channelId", "userId") DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_student_group_ins"()
RETURNS TRIGGER AS $$
DECLARE
  v_user_id UUID;
  v_group_channel_id UUID;
BEGIN
  SELECT s."userId" INTO v_user_id
  FROM "public"."StudentEnrollment" se
  JOIN "public"."Student" s ON s.id = se."studentId"
  WHERE se.id = NEW."enrollmentId";

  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_group_channel_id := "public"."chat_get_group_channel_id"(NEW."groupId");

  INSERT INTO "public"."ChannelMember" (
    id, "userId", "channelId", role
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_group_channel_id,
    'MEMBER'::"public"."ParticipantRole"
  )
  ON CONFLICT ("channelId", "userId") DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- Un étudiant quitte un groupe → il quitte le channel du groupe.
-- Pas de get-or-create ici : on ne crée jamais de channel pour retirer quelqu'un.
-- Seuls les MEMBER sont retirés (un OWNER enseignant reste).
-- Si le StudentGroup disparaît en cascade avec son inscription, l'inscription
-- n'est plus lisible : v_user_id est NULL et rien n'est retiré (pas d'erreur).
CREATE OR REPLACE FUNCTION "public"."trg_chat_on_student_group_del"()
RETURNS TRIGGER AS $$
DECLARE
  v_user_id UUID;
BEGIN
  SELECT s."userId" INTO v_user_id
  FROM "public"."StudentEnrollment" se
  JOIN "public"."Student" s ON s.id = se."studentId"
  WHERE se.id = OLD."enrollmentId";

  IF v_user_id IS NULL THEN
    RETURN OLD;
  END IF;

  DELETE FROM "public"."ChannelMember" cm
  USING "public"."Channel" ch
  WHERE cm."channelId" = ch.id
    AND ch."groupId" = OLD."groupId"
    AND ch.type = 'GROUP'::"public"."ChannelType"
    AND cm."userId" = v_user_id
    AND cm.role = 'MEMBER'::"public"."ParticipantRole";

  RETURN OLD;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- Inscription clôturée (endedAt NULL → date) : l'étudiant quitte le channel de
-- la classe et ceux de ses groupes. Inscription rouverte (endedAt → NULL) : il
-- les réintègre (ses StudentGroup existent toujours).
-- Toute date non nulle est traitée comme une clôture immédiate.
CREATE OR REPLACE FUNCTION "public"."trg_chat_on_student_enrollment_ended"()
RETURNS TRIGGER AS $$
DECLARE
  v_user_id UUID;
BEGIN
  SELECT s."userId" INTO v_user_id
  FROM "public"."Student" s
  WHERE s.id = NEW."studentId";

  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW."endedAt" IS NOT NULL THEN
    -- Clôture : channel de la classe + channels des groupes de cette inscription.
    DELETE FROM "public"."ChannelMember" cm
    USING "public"."Channel" ch
    WHERE cm."channelId" = ch.id
      AND cm."userId" = v_user_id
      AND cm.role = 'MEMBER'::"public"."ParticipantRole"
      AND (
        (ch.type = 'CLASS'::"public"."ChannelType" AND ch."classId" = NEW."classId")
        OR (
          ch.type = 'GROUP'::"public"."ChannelType"
          AND ch."groupId" IN (
            SELECT sg."groupId"
            FROM "public"."StudentGroup" sg
            WHERE sg."enrollmentId" = NEW.id
          )
        )
      );
  ELSE
    -- Réouverture : channel de la classe puis channels des groupes.
    INSERT INTO "public"."ChannelMember" (id, "userId", "channelId", role)
    VALUES (
      gen_random_uuid(),
      v_user_id,
      "public"."chat_get_class_channel_id"(NEW."classId"),
      'MEMBER'::"public"."ParticipantRole"
    )
    ON CONFLICT ("channelId", "userId") DO NOTHING;

    INSERT INTO "public"."ChannelMember" (id, "userId", "channelId", role)
    SELECT
      gen_random_uuid(),
      v_user_id,
      "public"."chat_get_group_channel_id"(sg."groupId"),
      'MEMBER'::"public"."ParticipantRole"
    FROM "public"."StudentGroup" sg
    WHERE sg."enrollmentId" = NEW.id
    ON CONFLICT ("channelId", "userId") DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- Un enseignant planifie une séance → il devient OWNER du channel de la classe
-- (et de celui du groupe si la séance vise un groupe ; groupId NULL = classe
-- entière). ON CONFLICT … DO UPDATE promeut un éventuel MEMBER (enseignant aussi
-- étudiant) sans réécrire une ligne déjà OWNER. Pas de retrait automatique :
-- un enseignant n'a pas de date de fin dans le modèle.
CREATE OR REPLACE FUNCTION "public"."trg_chat_on_schedule_ins"()
RETURNS TRIGGER AS $$
DECLARE
  v_user_id UUID;
BEGIN
  IF NEW."teacherId" IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT t."userId" INTO v_user_id
  FROM "public"."Teacher" t
  WHERE t.id = NEW."teacherId";

  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO "public"."ChannelMember" (id, "userId", "channelId", role)
  VALUES (
    gen_random_uuid(),
    v_user_id,
    "public"."chat_get_class_channel_id"(NEW."classId"),
    'OWNER'::"public"."ParticipantRole"
  )
  ON CONFLICT ("channelId", "userId")
  DO UPDATE SET role = EXCLUDED.role
  WHERE "ChannelMember".role <> EXCLUDED.role;

  IF NEW."groupId" IS NOT NULL THEN
    INSERT INTO "public"."ChannelMember" (id, "userId", "channelId", role)
    VALUES (
      gen_random_uuid(),
      v_user_id,
      "public"."chat_get_group_channel_id"(NEW."groupId"),
      'OWNER'::"public"."ParticipantRole"
    )
    ON CONFLICT ("channelId", "userId")
    DO UPDATE SET role = EXCLUDED.role
    WHERE "ChannelMember".role <> EXCLUDED.role;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- Archivage / restauration : le deletedAt de la cible est recopié sur son channel.
CREATE OR REPLACE FUNCTION "public"."trg_chat_on_class_archive"()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "public"."Channel"
  SET "deletedAt" = NEW."deletedAt"
  WHERE "classId" = NEW.id
    AND type = 'CLASS'::"public"."ChannelType";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_group_archive"()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "public"."Channel"
  SET "deletedAt" = NEW."deletedAt"
  WHERE "groupId" = NEW.id
    AND type = 'GROUP'::"public"."ChannelType";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- Renommage de la cible → le channel suit, SEULEMENT s'il porte encore l'ancien
-- nom de la cible. IS NOT DISTINCT FROM gère aussi le cas où le nom est NULL.
-- « AL » → « AL 2026-2027 » : le channel suit.
-- Channel renommé à la main (« Salle des AL ») : son nom diffère de OLD.name,
-- on n'y touche pas, il est détaché de la cible.
CREATE OR REPLACE FUNCTION "public"."trg_chat_on_class_rename"()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "public"."Channel"
  SET name = NEW."name"
  WHERE "classId" = NEW.id
    AND type = 'CLASS'::"public"."ChannelType"
    AND "deletedAt" IS NULL
    AND name IS NOT DISTINCT FROM OLD."name";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

CREATE OR REPLACE FUNCTION "public"."trg_chat_on_group_rename"()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "public"."Channel"
  SET name = NEW."name"
  WHERE "groupId" = NEW.id
    AND type = 'GROUP'::"public"."ChannelType"
    AND "deletedAt" IS NULL
    AND name IS NOT DISTINCT FROM OLD."name";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- Channel ORG : même contrainte que le helper (classId/groupId NULL), car
-- orgId est aussi porté par les channels CLASS, GROUP et DM de l'organisation.
CREATE OR REPLACE FUNCTION "public"."trg_chat_on_organization_rename"()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "public"."Channel"
  SET name = NEW."name"
  WHERE "orgId" = NEW.id
    AND type = 'ORG'::"public"."ChannelType"
    AND "classId" IS NULL
    AND "groupId" IS NULL
    AND "deletedAt" IS NULL
    AND name IS NOT DISTINCT FROM OLD."name";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- ─── Triggers ────────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS "trg_chat_on_user_organization_ins" ON "public"."UserOrganization";
CREATE TRIGGER "trg_chat_on_user_organization_ins"
AFTER INSERT ON "public"."UserOrganization"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_user_organization_ins"();

DROP TRIGGER IF EXISTS "trg_chat_on_class_ins" ON "public"."Class";
CREATE TRIGGER "trg_chat_on_class_ins"
AFTER INSERT ON "public"."Class"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_class_ins"();

DROP TRIGGER IF EXISTS "trg_chat_on_group_ins" ON "public"."Group";
CREATE TRIGGER "trg_chat_on_group_ins"
AFTER INSERT ON "public"."Group"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_group_ins"();

DROP TRIGGER IF EXISTS "trg_chat_on_student_enrollment_ins" ON "public"."StudentEnrollment";
CREATE TRIGGER "trg_chat_on_student_enrollment_ins"
AFTER INSERT ON "public"."StudentEnrollment"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_student_enrollment_ins"();

DROP TRIGGER IF EXISTS "trg_chat_on_student_group_ins" ON "public"."StudentGroup";
CREATE TRIGGER "trg_chat_on_student_group_ins"
AFTER INSERT ON "public"."StudentGroup"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_student_group_ins"();

DROP TRIGGER IF EXISTS "trg_chat_on_student_group_del" ON "public"."StudentGroup";
CREATE TRIGGER "trg_chat_on_student_group_del"
AFTER DELETE ON "public"."StudentGroup"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_student_group_del"();

DROP TRIGGER IF EXISTS "trg_chat_on_student_enrollment_ended" ON "public"."StudentEnrollment";
CREATE TRIGGER "trg_chat_on_student_enrollment_ended"
AFTER UPDATE OF "endedAt" ON "public"."StudentEnrollment"
FOR EACH ROW
WHEN (OLD."endedAt" IS DISTINCT FROM NEW."endedAt")
EXECUTE FUNCTION "public"."trg_chat_on_student_enrollment_ended"();

DROP TRIGGER IF EXISTS "trg_chat_on_schedule_ins" ON "public"."Schedule";
CREATE TRIGGER "trg_chat_on_schedule_ins"
AFTER INSERT ON "public"."Schedule"
FOR EACH ROW
EXECUTE FUNCTION "public"."trg_chat_on_schedule_ins"();

DROP TRIGGER IF EXISTS "trg_chat_on_class_archive" ON "public"."Class";
CREATE TRIGGER "trg_chat_on_class_archive"
AFTER UPDATE OF "deletedAt" ON "public"."Class"
FOR EACH ROW
WHEN (OLD."deletedAt" IS DISTINCT FROM NEW."deletedAt")
EXECUTE FUNCTION "public"."trg_chat_on_class_archive"();

DROP TRIGGER IF EXISTS "trg_chat_on_group_archive" ON "public"."Group";
CREATE TRIGGER "trg_chat_on_group_archive"
AFTER UPDATE OF "deletedAt" ON "public"."Group"
FOR EACH ROW
WHEN (OLD."deletedAt" IS DISTINCT FROM NEW."deletedAt")
EXECUTE FUNCTION "public"."trg_chat_on_group_archive"();

-- Renommage : ne se déclenche que si le nom change réellement (jamais à la lecture).
DROP TRIGGER IF EXISTS "trg_chat_on_class_rename" ON "public"."Class";
CREATE TRIGGER "trg_chat_on_class_rename"
AFTER UPDATE OF "name" ON "public"."Class"
FOR EACH ROW
WHEN (OLD."name" IS DISTINCT FROM NEW."name")
EXECUTE FUNCTION "public"."trg_chat_on_class_rename"();

DROP TRIGGER IF EXISTS "trg_chat_on_group_rename" ON "public"."Group";
CREATE TRIGGER "trg_chat_on_group_rename"
AFTER UPDATE OF "name" ON "public"."Group"
FOR EACH ROW
WHEN (OLD."name" IS DISTINCT FROM NEW."name")
EXECUTE FUNCTION "public"."trg_chat_on_group_rename"();

DROP TRIGGER IF EXISTS "trg_chat_on_organization_rename" ON "public"."Organization";
CREATE TRIGGER "trg_chat_on_organization_rename"
AFTER UPDATE OF "name" ON "public"."Organization"
FOR EACH ROW
WHEN (OLD."name" IS DISTINCT FROM NEW."name")
EXECUTE FUNCTION "public"."trg_chat_on_organization_rename"();

-- ─── Rattrapages (idempotents : rejouables à chaque post-migrate) ────────────

-- 1. Anciens noms techniques « org:<uuid> » / « class:<uuid> » / « group:<uuid> »
--    → nom réel. Un nom écrit à la main ne correspond jamais au motif exact.
UPDATE "public"."Channel" ch
SET name = o."name"
FROM "public"."Organization" o
WHERE o.id = ch."orgId"
  AND ch.type = 'ORG'::"public"."ChannelType"
  AND ch.name = 'org:' || ch."orgId"::text;

UPDATE "public"."Channel" ch
SET name = c."name"
FROM "public"."Class" c
WHERE c.id = ch."classId"
  AND ch.type = 'CLASS'::"public"."ChannelType"
  AND ch.name = 'class:' || ch."classId"::text;

UPDATE "public"."Channel" ch
SET name = g."name"
FROM "public"."Group" g
WHERE g.id = ch."groupId"
  AND ch.type = 'GROUP'::"public"."ChannelType"
  AND ch.name = 'group:' || ch."groupId"::text;

-- 2. Memberships périmés (étudiants) : inscription clôturée → plus membre du
--    channel de la classe. Seuls les MEMBER sont visés (jamais les OWNER).
DELETE FROM "public"."ChannelMember" cm
USING "public"."Channel" ch,
      "public"."StudentEnrollment" se,
      "public"."Student" s
WHERE cm."channelId" = ch.id
  AND ch.type = 'CLASS'::"public"."ChannelType"
  AND se."classId" = ch."classId"
  AND s.id = se."studentId"
  AND s."userId" = cm."userId"
  AND se."endedAt" IS NOT NULL
  AND cm.role = 'MEMBER'::"public"."ParticipantRole";

-- 3. Memberships périmés (étudiants) : inscription clôturée, ou plus de
--    StudentGroup pour ce groupe → plus membre du channel du groupe.
DELETE FROM "public"."ChannelMember" cm
USING "public"."Channel" ch,
      "public"."Group" g,
      "public"."StudentEnrollment" se,
      "public"."Student" s
WHERE cm."channelId" = ch.id
  AND ch.type = 'GROUP'::"public"."ChannelType"
  AND g.id = ch."groupId"
  AND se."classId" = g."classId"
  AND s.id = se."studentId"
  AND s."userId" = cm."userId"
  AND cm.role = 'MEMBER'::"public"."ParticipantRole"
  AND (
    se."endedAt" IS NOT NULL
    OR NOT EXISTS (
      SELECT 1
      FROM "public"."StudentGroup" sg
      WHERE sg."enrollmentId" = se.id
        AND sg."groupId" = ch."groupId"
    )
  );

-- 4. Enseignants existants : OWNER du channel de chaque classe (et groupe) où
--    ils ont des séances. DISTINCT avant l'appel du helper : un seul get-or-create
--    par couple (enseignant, classe/groupe), pas un par séance.
INSERT INTO "public"."ChannelMember" (id, "userId", "channelId", role)
SELECT
  gen_random_uuid(),
  x."userId",
  "public"."chat_get_class_channel_id"(x."classId"),
  'OWNER'::"public"."ParticipantRole"
FROM (
  SELECT DISTINCT t."userId", sc."classId"
  FROM "public"."Schedule" sc
  JOIN "public"."Teacher" t ON t.id = sc."teacherId"
  JOIN "public"."Class" c ON c.id = sc."classId"
  WHERE t."userId" IS NOT NULL
    AND sc."deletedAt" IS NULL
    AND c."deletedAt" IS NULL
) x
ON CONFLICT ("channelId", "userId")
DO UPDATE SET role = EXCLUDED.role
WHERE "ChannelMember".role <> EXCLUDED.role;

INSERT INTO "public"."ChannelMember" (id, "userId", "channelId", role)
SELECT
  gen_random_uuid(),
  x."userId",
  "public"."chat_get_group_channel_id"(x."groupId"),
  'OWNER'::"public"."ParticipantRole"
FROM (
  SELECT DISTINCT t."userId", sc."groupId"
  FROM "public"."Schedule" sc
  JOIN "public"."Teacher" t ON t.id = sc."teacherId"
  JOIN "public"."Group" g ON g.id = sc."groupId"
  JOIN "public"."Class" c ON c.id = g."classId"
  WHERE t."userId" IS NOT NULL
    AND sc."groupId" IS NOT NULL
    AND sc."deletedAt" IS NULL
    AND g."deletedAt" IS NULL
    AND c."deletedAt" IS NULL
) x
ON CONFLICT ("channelId", "userId")
DO UPDATE SET role = EXCLUDED.role
WHERE "ChannelMember".role <> EXCLUDED.role;

-- 5. Archivage : channels des classes / groupes déjà archivés.
UPDATE "public"."Channel" ch
SET "deletedAt" = c."deletedAt"
FROM "public"."Class" c
WHERE c.id = ch."classId"
  AND ch.type = 'CLASS'::"public"."ChannelType"
  AND c."deletedAt" IS NOT NULL
  AND ch."deletedAt" IS NULL;

UPDATE "public"."Channel" ch
SET "deletedAt" = g."deletedAt"
FROM "public"."Group" g
WHERE g.id = ch."groupId"
  AND ch.type = 'GROUP'::"public"."ChannelType"
  AND g."deletedAt" IS NOT NULL
  AND ch."deletedAt" IS NULL;