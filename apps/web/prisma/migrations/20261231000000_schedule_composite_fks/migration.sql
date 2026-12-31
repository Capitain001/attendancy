-- DropForeignKey
ALTER TABLE "public"."Schedule" DROP CONSTRAINT IF EXISTS "Schedule_courseId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Schedule" DROP CONSTRAINT IF EXISTS "Schedule_roomId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Schedule" DROP CONSTRAINT IF EXISTS "Schedule_teacherId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Course_id_classId_orgId_key" ON "public"."Course"("id", "classId", "orgId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Group_id_classId_key" ON "public"."Group"("id", "classId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Room_id_orgId_key" ON "public"."Room"("id", "orgId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Teacher_id_orgId_key" ON "public"."Teacher"("id", "orgId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Schedule_courseId_classId_orgId_fkey') THEN
    ALTER TABLE "public"."Schedule" ADD CONSTRAINT "Schedule_courseId_classId_orgId_fkey" FOREIGN KEY ("courseId", "classId", "orgId") REFERENCES "public"."Course"("id", "classId", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Schedule_roomId_orgId_fkey') THEN
    ALTER TABLE "public"."Schedule" ADD CONSTRAINT "Schedule_roomId_orgId_fkey" FOREIGN KEY ("roomId", "orgId") REFERENCES "public"."Room"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Schedule_teacherId_orgId_fkey') THEN
    ALTER TABLE "public"."Schedule" ADD CONSTRAINT "Schedule_teacherId_orgId_fkey" FOREIGN KEY ("teacherId", "orgId") REFERENCES "public"."Teacher"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
