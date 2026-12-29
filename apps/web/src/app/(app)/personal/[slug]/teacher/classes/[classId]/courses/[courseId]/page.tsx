// src/app/(app)/personal/[slug]/teacher/classes/[classId]/courses/[courseId]/page.tsx
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { PersonalCourseDetailScreen } from "@/components/personal/teacher/screen/PersonalCourseDetailScreen";
import type { CourseFormValues } from "@/components/personal/teacher/section/PersonalCourseEditSheet";
import { updatePersonalCourseAction } from "@/features/personal/services/course";
import { courseEvaluationsPath, personal } from "@/modules/personal/paths";
import { getCourseDetailAction, removeCourseAction } from "@/services/course";
import { getPlanningResourcesAction } from "@/services/planning";
import { getCourseScheduleAction } from "@/services/schedule";
import { getCurrentTeacherId } from "@/services/teacher";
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

  const [courseResult, teacherId] = await Promise.all([
    getCourseDetailAction(courseId),
    getCurrentTeacherId(),
  ]);
  const course = "data" in courseResult ? courseResult.data : null;

  // Le cours doit appartenir à la classe de l'URL
  if (!course || course.classId !== classId) {
    notFound();
  }

  const coursesHref = `${personal.classes(slug)}/${classId}/courses`;
  // Planning complet de la classe : destination du lien « autres séances »
  const planningHref = `${personal.home(slug)}/planning?classId=${classId}`;

  // Séances du cours (lecture riche : prof, groupe, verrou, notes...) et ressources de
  // la classe pour le formulaire de séance. Les deux sont indépendantes : en parallèle.
  const [scheduleResult, resourcesResult] = await Promise.all([
    getCourseScheduleAction(courseId),
    getPlanningResourcesAction(classId),
  ]);
  const schedules = "data" in scheduleResult && scheduleResult.data ? scheduleResult.data : [];

  // Le formulaire planifie ce cours uniquement : on ne lui laisse que lui dans la liste
  // (le cours est alors présélectionné, sans sélecteur à manipuler).
  // null = ressources indisponibles : la planification est alors désactivée dans l'écran.
  const resources =
    "data" in resourcesResult && resourcesResult.data
      ? {
          ...resourcesResult.data,
          courses: resourcesResult.data.courses.filter((c) => c.id === courseId),
        }
      : null;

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
      planningHref={planningHref}
      evaluationsHref={courseEvaluationsPath(slug, classId, courseId)}
      schedules={schedules}
      resources={resources}
      teacherId={teacherId}
      onUpdate={updateCourseForm}
      onRemove={removeCourseForm}
    />
  );
}