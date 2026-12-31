-- Class → AcademicYear : même organisation

-- DropForeignKey
ALTER TABLE "public"."Class" DROP CONSTRAINT "Class_academicYearId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "AcademicYear_id_orgId_key" ON "public"."AcademicYear"("id", "orgId");

-- AddForeignKey
ALTER TABLE "public"."Class" ADD CONSTRAINT "Class_academicYearId_orgId_fkey" FOREIGN KEY ("academicYearId", "orgId") REFERENCES "public"."AcademicYear"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;
