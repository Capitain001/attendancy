-- Lot 2 : clés composées (même organisation) du domaine académique

-- DropForeignKey
ALTER TABLE "public"."Course" DROP CONSTRAINT "Course_ueCourseId_fkey";

-- DropForeignKey
ALTER TABLE "public"."UECourse" DROP CONSTRAINT "UECourse_ueId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ProgramTrack" DROP CONSTRAINT "ProgramTrack_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Program" DROP CONSTRAINT "Program_programTrackId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "Department_id_orgId_key" ON "public"."Department"("id", "orgId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgramTrack_id_orgId_key" ON "public"."ProgramTrack"("id", "orgId");

-- CreateIndex
CREATE UNIQUE INDEX "UE_id_orgId_key" ON "public"."UE"("id", "orgId");

-- CreateIndex
CREATE UNIQUE INDEX "UECourse_id_orgId_key" ON "public"."UECourse"("id", "orgId");

-- AddForeignKey
ALTER TABLE "public"."Course" ADD CONSTRAINT "Course_ueCourseId_orgId_fkey" FOREIGN KEY ("ueCourseId", "orgId") REFERENCES "public"."UECourse"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."UECourse" ADD CONSTRAINT "UECourse_ueId_orgId_fkey" FOREIGN KEY ("ueId", "orgId") REFERENCES "public"."UE"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ProgramTrack" ADD CONSTRAINT "ProgramTrack_departmentId_orgId_fkey" FOREIGN KEY ("departmentId", "orgId") REFERENCES "public"."Department"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Program" ADD CONSTRAINT "Program_programTrackId_orgId_fkey" FOREIGN KEY ("programTrackId", "orgId") REFERENCES "public"."ProgramTrack"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;
