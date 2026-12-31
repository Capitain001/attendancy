-- Rename table ClassCode → ClassAccess
ALTER TABLE "public"."ClassCode" RENAME TO "ClassAccess";

-- Rename primary key & indexes
ALTER INDEX "public"."ClassCode_pkey" RENAME TO "ClassAccess_pkey";
ALTER INDEX "public"."ClassCode_classId_key" RENAME TO "ClassAccess_classId_key";
ALTER INDEX "public"."ClassCode_code_key" RENAME TO "ClassAccess_code_key";
ALTER INDEX "public"."ClassCode_classId_orgId_key" RENAME TO "ClassAccess_classId_orgId_key";
ALTER INDEX "public"."ClassCode_orgId_idx" RENAME TO "ClassAccess_orgId_idx";

-- Rename foreign keys
ALTER TABLE "public"."ClassAccess" RENAME CONSTRAINT "ClassCode_classId_orgId_fkey" TO "ClassAccess_classId_orgId_fkey";
ALTER TABLE "public"."ClassAccess" RENAME CONSTRAINT "ClassCode_orgId_fkey" TO "ClassAccess_orgId_fkey";
