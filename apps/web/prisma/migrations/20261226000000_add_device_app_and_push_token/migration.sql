-- CreateEnum
CREATE TYPE "public"."UserApp" AS ENUM ('TEACHER', 'CHAT', 'DESKTOP');

-- AlterTable
ALTER TABLE "public"."UserDevice" ADD COLUMN "app" "public"."UserApp",
ADD COLUMN "pushToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "UserDevice_pushToken_key" ON "public"."UserDevice"("pushToken");
