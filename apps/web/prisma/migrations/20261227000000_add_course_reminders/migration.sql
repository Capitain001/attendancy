-- AlterTable
ALTER TABLE "public"."Notification" ADD COLUMN "dedupeKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "public"."Notification"("dedupeKey");

-- CreateTable
CREATE TABLE "public"."NotificationPreference" (
    "userId" UUID NOT NULL,
    "courseReminderDelay" INTEGER DEFAULT 15,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "public"."NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Lue et écrite par le serveur uniquement : aucun accès via l'API Supabase
ALTER TABLE "public"."NotificationPreference" ENABLE ROW LEVEL SECURITY;
