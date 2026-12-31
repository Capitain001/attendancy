-- Class.orgId : copie de l'orgId du parcours, imposée par clé composée

-- Ajout sans NOT NULL, le temps de remplir les classes existantes
ALTER TABLE "public"."Class" ADD COLUMN "orgId" UUID;

UPDATE "public"."Class" c SET "orgId" = t."orgId"
FROM "public"."ProgramTrack" t WHERE t.id = c."programTrackId";

ALTER TABLE "public"."Class" ALTER COLUMN "orgId" SET NOT NULL;

-- DropForeignKey
ALTER TABLE "public"."Class" DROP CONSTRAINT "Class_programTrackId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Course" DROP CONSTRAINT "Course_classId_fkey";

-- CreateIndex
CREATE INDEX "Class_orgId_idx" ON "public"."Class"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "Class_id_orgId_key" ON "public"."Class"("id", "orgId");

-- AddForeignKey
ALTER TABLE "public"."Class" ADD CONSTRAINT "Class_programTrackId_orgId_fkey" FOREIGN KEY ("programTrackId", "orgId") REFERENCES "public"."ProgramTrack"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Course" ADD CONSTRAINT "Course_classId_orgId_fkey" FOREIGN KEY ("classId", "orgId") REFERENCES "public"."Class"("id", "orgId") ON DELETE CASCADE ON UPDATE CASCADE;
