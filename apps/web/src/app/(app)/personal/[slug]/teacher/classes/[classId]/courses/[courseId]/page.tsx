// src/app/(app)/personal/[slug]/teacher/classes/[classId]/courses/[courseId]/page.tsx
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { PersonalCourseDetailScreen } from "@/components/personal/teacher/screen/PersonalCourseDetailScreen";
import { FeedbackToast } from "@/components/tools/toast/FeedbackToast";
import { updatePersonalCourseFormAction } from "@/features/personal/services/course";
import { personal } from "@/modules/personal/paths";
import { getCourseDetailAction, removeCourseAction } from "@/services/course";
import { getFeedback, withParams } from "@/utils/server/form/action";

export const metadata: Metadata = {
  title: "Détail du cours | Attendancy",
  robots: { index: false, follow: false },
};

interface ClassCourseDetailPageProps {
  params: Promise<{ slug: string; classId: string; courseId: string }>;
  // Retour de la modification (?status=update | ?error=update)
  searchParams: Promise<{ error?: string; status?: string }>;
}

// Page serveur : charge le cours et fournit données + actions à l'écran.
export default async function ClassCourseDetailPage({
  params,
  searchParams,
}: ClassCourseDetailPageProps) {
  await connection();
  const [{ slug, classId, courseId }, query] = await Promise.all([params, searchParams]);

  const courseResult = await getCourseDetailAction(courseId);
  const course = "data" in courseResult ? courseResult.data : null;

  // Le cours doit appartenir à la classe de l'URL
  if (!course || course.classId !== classId) {
    notFound();
  }

  const feedback = getFeedback("course", query);
  const coursesHref = `${personal.classes(slug)}/${classId}/courses`;

  // Supprime le cours puis retourne à la liste (le cours supprimé n'a plus de page).
  // courseId vient des params de la page, pas du formulaire.
  async function removeCourseForm() {
    "use server";
    const res = await removeCourseAction(courseId);

    // redirect lève une exception : dernière instruction, hors try/catch.
    redirect(withParams(coursesHref, res.error ? { error: "remove" } : { status: "remove" }));
  }

  return (
    <>
      <FeedbackToast error={feedback.error} status={feedback.status} />
      {/* key : la redirection (?status / ?error) remonte l'écran, ce qui referme la sheet */}
      <PersonalCourseDetailScreen
        key={query.status ?? query.error ?? "idle"}
        course={course}
        coursesHref={coursesHref}
        onUpdate={updatePersonalCourseFormAction.bind(null, courseId)}
        onRemove={removeCourseForm}
      />
    </>
  );
}