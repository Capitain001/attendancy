-- AlterTable
ALTER TABLE "public"."Session" ADD COLUMN "attendanceValidatedAt" TIMESTAMP(3);

-- Historique : les séances déjà closes ont leurs présences figées
UPDATE "public"."Session"
SET "attendanceValidatedAt" = COALESCE("checkOut", "updatedAt")
WHERE "status" = 'COMPLETED';
