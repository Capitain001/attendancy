import type { Metadata } from "next";
import { connection } from "next/server";

import { TeacherEvaluationsOverview } from "@/components/personal/teacher/evaluations/TeacherEvaluationsOverview";
import { getTeacherCoursesAction } from "@/services/course-teacher";
import { getTeacherEvaluationsAction } from "@/services/evaluation";

export const metadata: Metadata = {
  title: "Évaluations | Attendancy",
  robots: { index: false, follow: false },
};

export default async function TeacherEvaluationsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [courses, evaluations] = await Promise.all([
    getTeacherCoursesAction(),
    getTeacherEvaluationsAction(),
  ]);

  return (
    <TeacherEvaluationsOverview
      slug={slug}
      courses={courses.data ?? []}
      evaluations={evaluations.data ?? []}
      error={courses.error ?? evaluations.error}
    />
  );
}
