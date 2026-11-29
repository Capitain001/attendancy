// src/app/(app)/personal/[slug]/teacher/attendance/page.tsx
import { connection } from "next/server";
import { Card, CardContent } from "@/components/ui/card";
import { TeacherAttendanceOverview } from "@/components/teacher/attendance/TeacherAttendanceOverview";
import { getTeacherAttendanceOverviewAction } from "@/services/attendance";

export default async function PersonalTeacherAttendancePage() {
  await connection();

  const result = await getTeacherAttendanceOverviewAction();
  if ("error" in result) return <TeacherAttendanceLoadError message={result.error} />;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Présences</h1>
      </header>
      <TeacherAttendanceOverview overview={result.data} />
    </div>
  );
}

function TeacherAttendanceLoadError({ message }: { message?: string }) {
  return (
    <Card className="rounded-xs">
      <CardContent className="py-12 text-center text-sm text-destructive">
        {message ?? "Impossible de charger les présences."}
      </CardContent>
    </Card>
  );
}