// src/app/(app)/personal/[slug]/teacher/classes/[classId]/courses/[courseId]/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Calendar } from "lucide-react";

import { DeletePCourseModal } from "@/components/personal/teacher/courses/DeletePCourseModal";
import {
  CourseInfoList,
  CourseInfoRow,
} from "@/components/personal/teacher/courses/CourseRows";
import { FeedbackToast } from "@/components/tools/toast/FeedbackToast";
import { personal } from "@/modules/personal/paths";
import { getCourseDetailAction, removeCourseAction } from "@/services/course";
import { getFeedback, withParams } from "@/utils/server/form/action";

export const metadata: Metadata = {
  title: "Détail du cours | Attendancy",
  robots: { index: false, follow: false },
};

// ═══ STYLES ═════════════════════════════════════════════════════════════

// Panneau : en-tête teinté + corps sur fond de page.
const panel = "overflow-hidden rounded-xs border border-foreground/15";
const panelHeader = "flex items-center gap-2 bg-foreground/[0.04] px-4 py-3";
const panelTitle = "text-xs font-semibold uppercase tracking-wider text-foreground/75";

// Nombre max de séances listées : le reste est résumé en une ligne.
const MAX_SCHEDULES = 5;

// Date et heure en français. Formatage serveur : aucun JS client.
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

interface ClassCourseDetailPageProps {
  params: Promise<{ slug: string; classId: string; courseId: string }>;
  // Retour d'une action de formulaire (?status=update après une modification)
  searchParams: Promise<{ error?: string; status?: string }>;
}

export default async function ClassCourseDetailPage({
  params,
  searchParams,
}: ClassCourseDetailPageProps) {
  await connection();
  const [{ slug, classId, courseId }, query] = await Promise.all([params, searchParams]);

  // La classe vient déjà du détail du cours (course.class) : pas d'appel dédié.
  const courseResult = await getCourseDetailAction(courseId);
  const course = "data" in courseResult ? courseResult.data : null;

  // Le cours doit appartenir à la classe de l'URL
  if (!course || course.classId !== classId) {
    notFound();
  }

  const feedback = getFeedback("course", query);
  const coursesHref = `${personal.classes(slug)}/${classId}/courses`;
  // Écran d'édition de l'identité du cours
  const editHref = `${coursesHref}/${courseId}/edit`;

  // Server action inline : supprime le cours puis retourne à la liste.
  // courseId vient des params de la page (pas du formulaire).
  async function removeCourseForm() {
    "use server";
    const res = await removeCourseAction(courseId);

    // redirect lève une exception : dernière instruction, hors try/catch.
    // Le cours supprimé n'a plus de page : on retourne à la liste.
    redirect(withParams(coursesHref, res.error ? { error: "remove" } : { status: "remove" }));
  }

  const visibleSchedules = course.schedules.slice(0, MAX_SCHEDULES);
  const hiddenSchedules = course.schedules.length - visibleSchedules.length;

  return (
    <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <header className="space-y-4">
          {/* Contexte du cours sur une ligne : classe (lien vers la liste des cours), semestre */}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground/70">
            <Link
              href={coursesHref}
              className="font-medium text-foreground underline-offset-4 transition-colors hover:underline"
            >
              {course.class.name}
            </Link>
            {course.term?.name && <span>{course.term.name}</span>}
          </p>

          {/* Titre = nom du cours (comme le sheet de séance) ; Modifier ouvre l'écran d'édition */}
          <div className="flex items-start justify-between gap-4">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight text-foreground">
              {course.name}
            </h1>
            <Link
              href={editHref}
              className="inline-flex h-9 shrink-0 items-center rounded-sm border border-foreground/15 px-3 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5"
            >
              Modifier
            </Link>
          </div>
        </header>

        <FeedbackToast error={feedback.error} status={feedback.status} />

        {/* Chiffres clés : lignes libellé / valeur séparées par des traits */}
        <CourseInfoList>
          <CourseInfoRow label="Étudiants" value={course.class._count.studentEnrollments} />
          <CourseInfoRow label="Crédits" value={course.credits} />
          <CourseInfoRow
            label="Durée"
            value={`${course.durationDone}h / ${course.durationTotal}h`}
          />
          <CourseInfoRow label="Séances" value={course.schedules.length} />
        </CourseInfoList>

        {course.description && (
          <p className="border-l-2 border-primary pl-4 text-sm leading-relaxed text-foreground/80">
            {course.description}
          </p>
        )}

        <section className={panel}>
          <div className={panelHeader}>
            <Calendar aria-hidden="true" className="size-4 text-primary" />
            <h2 className={panelTitle}>Séances planifiées</h2>
          </div>
          {course.schedules.length === 0 ? (
            <p className="p-4 text-sm text-foreground/60">Aucune séance planifiée.</p>
          ) : (
            <ul className="divide-y divide-foreground/10">
              {visibleSchedules.map((schedule) => (
                <li key={schedule.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium capitalize">
                      {dateFormat.format(schedule.startTime)}
                    </p>
                    <p className="text-xs text-foreground/60">
                      {timeFormat.format(schedule.startTime)} – {timeFormat.format(schedule.endTime)}
                      {` · ${schedule.room.name}`}
                    </p>
                  </div>
                  {/* Statut brut : à traduire avec un mapping si les valeurs de l'enum sont en anglais */}
                  <span className="shrink-0 rounded-sm bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-foreground/70">
                    {schedule.status}
                  </span>
                </li>
              ))}
              {hiddenSchedules > 0 && (
                <li className="px-4 py-3 text-xs text-foreground/60">
                  + {hiddenSchedules} autre{hiddenSchedules > 1 ? "s" : ""} séance
                  {hiddenSchedules > 1 ? "s" : ""}
                </li>
              )}
            </ul>
          )}
        </section>

        {/* Suppression : en bas, séparée du contenu, action secondaire et discrète */}
        <section className="flex flex-col gap-3 rounded-xs border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-0.5">
            <h2 className="text-sm font-semibold">Supprimer ce cours</h2>
            <p className="text-xs text-foreground/70">
              Le cours et ses séances seront retirés de la classe.
            </p>
          </div>
          <DeletePCourseModal courseName={course.name} action={removeCourseForm} />
        </section>
      </div>
    </main>
  );
}