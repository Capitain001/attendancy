// src/app/(app)/personal/[slug]/teacher/notifications/settings/page.tsx
import { connection } from "next/server";
import { NotificationSettings } from "@/components/notification/NotificationSettings";

export default async function Page() {
  await connection();
  return <NotificationSettings />;
}
