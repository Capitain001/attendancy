-- DropForeignKey
ALTER TABLE "Teacher" DROP CONSTRAINT "Teacher_departmentId_orgId_fkey";

-- DropForeignKey
ALTER TABLE "UserOrganization" DROP CONSTRAINT "UserOrganization_departmentId_fkey";

-- AlterTable
ALTER TABLE "Teacher" DROP COLUMN "departmentId";

-- AlterTable
ALTER TABLE "UserOrganization" DROP COLUMN "departmentId";
