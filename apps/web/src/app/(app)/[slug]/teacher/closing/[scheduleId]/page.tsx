// src/app/(app)/[slug]/teacher/closing/[scheduleId]/page.tsx
import { connection } from "next/server";
import { getCurrentTeacherId } from "@/services/teacher";
import { SessionClosingScreen } from "@/components/session/closing/SessionClosingScreen";

export default async function TeacherClosingPage({ params }: { params: Promise<{ slug: string; scheduleId: string }> }) {
  await connection();

  const { slug, scheduleId } = await params;
  const teacherId = await getCurrentTeacherId();
  if (!teacherId) return <div />;

  return <SessionClosingScreen scheduleId={scheduleId} teacherId={teacherId} reportBasePath={`/${encodeURIComponent(slug)}/teacher/sessions`} />;
}
