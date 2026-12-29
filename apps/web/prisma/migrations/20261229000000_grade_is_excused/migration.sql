-- AlterTable
ALTER TABLE "public"."Grade" DROP COLUMN "status",
ADD COLUMN     "isExcused" BOOLEAN NOT NULL DEFAULT false;

-- DropEnum
DROP TYPE "public"."GradeStatus";
