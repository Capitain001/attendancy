-- Groupe et département : clés composées gérées par Prisma

-- Ancienne contrainte posée par post-migrate
ALTER TABLE "public"."Schedule" DROP CONSTRAINT IF EXISTS "schedule_group_same_class";

-- Ancienne contrainte posée par post-migrate
ALTER TABLE "public"."UE" DROP CONSTRAINT IF EXISTS "ue_department_same_org";

-- Ancienne contrainte posée par post-migrate
ALTER TABLE "public"."Teacher" DROP CONSTRAINT IF EXISTS "teacher_department_same_org";

-- DropForeignKey
ALTER TABLE "public"."Schedule" DROP CONSTRAINT "Schedule_groupId_fkey";

-- DropForeignKey
ALTER TABLE "public"."UE" DROP CONSTRAINT "UE_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Teacher" DROP CONSTRAINT "Teacher_departmentId_fkey";

-- AddForeignKey
ALTER TABLE "public"."Schedule" ADD CONSTRAINT "Schedule_groupId_classId_fkey" FOREIGN KEY ("groupId", "classId") REFERENCES "public"."Group"("id", "classId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."UE" ADD CONSTRAINT "UE_departmentId_orgId_fkey" FOREIGN KEY ("departmentId", "orgId") REFERENCES "public"."Department"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Teacher" ADD CONSTRAINT "Teacher_departmentId_orgId_fkey" FOREIGN KEY ("departmentId", "orgId") REFERENCES "public"."Department"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;
