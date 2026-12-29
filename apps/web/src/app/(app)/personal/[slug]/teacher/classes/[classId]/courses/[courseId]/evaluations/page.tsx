import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { PersonalCourseEvaluationsScreen } from "@/components/personal/teacher/evaluations/PersonalCourseEvaluationsScreen";
import { courseEvaluationsPath, personal } from "@/modules/personal/paths";
import { getCourseDetailAction } from "@/services/course";

export const metadata: Metadata = {
  title: "Évaluations | Attendancy",
  robots: { index: false, follow: false },
};

export default async function CourseEvaluationsPage({
  params,
}: {
  params: Promise<{ slug: string; classId: string; courseId: string }>;
}) {
  await connection();
  const { slug, classId, courseId } = await params;

  const result = await getCourseDetailAction(courseId);
  const course = "data" in result ? result.data : null;
  if (!course || course.classId !== classId) notFound();

  return (
    <PersonalCourseEvaluationsScreen
      courseId={courseId}
      courseName={course.name}
      courseHref={`${personal.classes(slug)}/${classId}/courses/${courseId}`}
      basePath={courseEvaluationsPath(slug, classId, courseId)}
    />
  );
}
