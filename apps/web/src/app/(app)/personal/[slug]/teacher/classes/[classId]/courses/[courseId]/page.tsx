// src/app/(app)/personal/[slug]/teacher/classes/[classId]/courses/[courseId]/page.tsx
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { PersonalCourseDetailScreen } from "@/components/personal/teacher/screen/PersonalCourseDetailScreen";
import type { CourseFormValues } from "@/components/personal/teacher/section/PersonalCourseEditSheet";
import { updatePersonalCourseAction } from "@/features/personal/services/course";
import { personal } from "@/modules/personal/paths";
import { getCourseDetailAction, removeCourseAction } from "@/services/course";
import { withParams } from "@/utils/server/form/action";

export const metadata: Metadata = {
  title: "Détail du cours | Attendancy",
  robots: { index: false, follow: false },
};

interface ClassCourseDetailPageProps {
  params: Promise<{ slug: string; classId: string; courseId: string }>;
}

// Page serveur : charge le cours et fournit données + actions à l'écran.
export default async function ClassCourseDetailPage({ params }: ClassCourseDetailPageProps) {
  await connection();
  const { slug, classId, courseId } = await params;

  const courseResult = await getCourseDetailAction(courseId);
  const course = "data" in courseResult ? courseResult.data : null;

  // Le cours doit appartenir à la classe de l'URL
  if (!course || course.classId !== classId) {
    notFound();
  }

  const coursesHref = `${personal.classes(slug)}/${classId}/courses`;

  // Modifie le cours. courseId vient des params de la page, jamais du client.
  // Le résultat revient à la sheet : erreur affichée dans la sheet, ou fermeture en succès.
  async function updateCourseForm(values: CourseFormValues) {
    "use server";
    const res = await updatePersonalCourseAction({ courseId, data: values });
    // Seule l'erreur revient au client, pas la ligne DB.
    return { error: "error" in res ? res.error : undefined };
  }

  // Supprime le cours puis retourne à la liste (le cours supprimé n'a plus de page).
  async function removeCourseForm() {
    "use server";
    const res = await removeCourseAction(courseId);

    // redirect lève une exception : dernière instruction, hors try/catch.
    redirect(withParams(coursesHref, res.error ? { error: "remove" } : { status: "remove" }));
  }

  return (
    <PersonalCourseDetailScreen
      course={course}
      coursesHref={coursesHref}
      onUpdate={updateCourseForm}
      onRemove={removeCourseForm}
    />
  );
}