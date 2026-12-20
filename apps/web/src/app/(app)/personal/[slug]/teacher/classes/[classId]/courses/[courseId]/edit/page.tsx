// src/app/(app)/personal/[slug]/teacher/classes/[classId]/courses/[courseId]/edit/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import {
  CourseFieldList,
  CourseFieldRow,
  CourseTextareaRow,
} from "@/components/personal/teacher/courses/CourseRows";
import { FeedbackToast } from "@/components/tools/toast/FeedbackToast";
import { updatePersonalCourseFormAction } from "@/features/personal/services/course";
import { personal } from "@/modules/personal/paths";
import { getCourseDetailAction } from "@/services/course";
import { getFeedback, withParams } from "@/utils/server/form/action";

export const metadata: Metadata = {
  title: "Modifier le cours | Attendancy",
  robots: { index: false, follow: false },
};

// ═══ STYLES ═════════════════════════════════════════════════════════════

const cancelButton =
  "inline-flex h-10 items-center rounded-sm px-4 text-sm font-medium text-foreground/70 transition-colors hover:text-foreground";

const saveButton =
  "h-10 cursor-pointer rounded-sm bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90";

interface EditClassCoursePageProps {
  params: Promise<{ slug: string; classId: string; courseId: string }>;
  // Retour d'une action de formulaire (?error=update si l'enregistrement a échoué)
  searchParams: Promise<{ error?: string; status?: string }>;
}

// Écran d'édition : uniquement l'identité du cours (ni stats, ni séances, ni suppression).
// Composant serveur + formulaire HTML natif : aucun JS client.
export default async function EditClassCoursePage({
  params,
  searchParams,
}: EditClassCoursePageProps) {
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
  const courseHref = `${coursesHref}/${courseId}`;
  const editHref = `${courseHref}/edit`;

  // Server action inline : enregistre puis redirige.
  // courseId vient des params de la page (pas du formulaire).
  async function updateCourseForm(formData: FormData) {
    "use server";
    const res = await updatePersonalCourseFormAction(courseId, formData);

    // redirect lève une exception : dernière instruction, hors try/catch.
    // Succès : retour à la fiche (toast « Cours modifié »). Échec : on reste sur l'édition.
    // redirect(
    //   res.error
    //     ? withParams(editHref, { error: "update" })
    //     : withParams(courseHref, { status: "update" }),
    // );
  }

  return (
    <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <header className="space-y-4">
          {/* Contexte : classe (lien vers la liste des cours), semestre */}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground/70">
            <Link
              href={coursesHref}
              className="font-medium text-foreground underline-offset-4 transition-colors hover:underline"
            >
              {course.class.name}
            </Link>
            {course.term?.name && <span>{course.term.name}</span>}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Modifier le cours
          </h1>
        </header>

        <FeedbackToast error={feedback.error} status={feedback.status} />

        <form action={updateCourseForm} className="space-y-8">
          {/* Mêmes lignes que la fiche : la valeur devient un champ.
              required / min / step / maxLength : contraintes natives du navigateur. */}
          <CourseFieldList>
            <CourseFieldRow
              label="Nom"
              name="name"
              defaultValue={course.name}
              required
              maxLength={100}
            />
            <CourseFieldRow
              label="Crédits"
              name="credits"
              type="number"
              defaultValue={course.credits}
              required
              min={0}
              step={0.5}
            />
            <CourseFieldRow
              label="Durée prévue"
              name="durationTotal"
              type="number"
              defaultValue={course.durationTotal}
              required
              min={0}
              step={1}
              suffix="h"
            />
            <CourseTextareaRow
              label="Description"
              name="description"
              defaultValue={course.description ?? ""}
              maxLength={500}
            />
          </CourseFieldList>

          {/* Annuler à gauche (retour à la fiche, rien n'est enregistré), enregistrer à droite */}
          <div className="flex justify-end gap-2">
            <Link href={courseHref} className={cancelButton}>
              Annuler
            </Link>
            <button type="submit" className={saveButton}>
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}