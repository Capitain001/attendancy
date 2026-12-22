// src/app/(app)/personal/[slug]/teacher/attendance/page.tsx
import type { Metadata } from "next";
import { connection } from "next/server";

import { PersonalTeacherAttendanceOverview } from "@/components/personal/teacher/attendance/PersonalTeacherAttendanceOverview";
import { getTeacherAttendanceOverviewAction } from "@/services/attendance";
import { getTeacherPastSessionsAction } from "@/services/session";
import { getCurrentTeacherId, getTeacherStatsAction } from "@/services/teacher";

export const metadata: Metadata = {
  title: "Présence | Attendancy",
  robots: { index: false, follow: false },
};

export default async function PersonalTeacherAttendancePage() {
  await connection();

  const teacherId = await getCurrentTeacherId();

  const [statsRes, sessionsRes, overviewRes] = await Promise.all([
    teacherId ? getTeacherStatsAction(teacherId) : Promise.resolve(null),
    teacherId
      ? getTeacherPastSessionsAction({ teacherId, page: 1 })
      : Promise.resolve(null),
    getTeacherAttendanceOverviewAction(),
  ]);

  const stats = statsRes?.data ?? null;
  const recentSessions = sessionsRes?.data?.sessions ?? [];
  const overview = overviewRes?.data ?? null;
  
  const firstError =
    (statsRes && "error" in statsRes && statsRes.error) ||
    (sessionsRes && "error" in sessionsRes && sessionsRes.error) ||
    ("error" in overviewRes && overviewRes.error) ||
    null;

  return (
    <PersonalTeacherAttendanceOverview
      stats={stats}
      recentSessions={recentSessions}
      overview={overview}
      loadError={!stats && !overview ? firstError : null}
    />
  );
}
