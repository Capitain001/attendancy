// src/app/(app)/personal/[slug]/teacher/classes/[classId]/courses/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, BookOpen, ChevronRight, Clock } from "lucide-react";

import { personal } from "@/modules/personal/paths";
import { getFeedback } from "@/utils/server/form/action";
import { validateUUID } from "@/utils/server/validation";
import { getPersonalClassesAction } from "@/features/personal/services/class";
import { getPersonalCoursesAction } from "@/features/personal/services/course";
import { FeedbackToast } from "@/components/tools/toast/FeedbackToast";
import { CreatePCourseModal } from "@/components/personal/teacher/courses/CreatePCourseModal";

export const metadata: Metadata = {
  title: "Mes cours | Attendancy",
  robots: { index: false, follow: false },
};

interface ClassCoursesPageProps {
  params: Promise<{ slug: string; classId: string }>;
  searchParams: Promise<{ error?: string; status?: string }>;
}

export default async function ClassCoursesPage({ params, searchParams }: ClassCoursesPageProps) {
  await connection();
  const [{ slug, classId: rawClassId }, query] = await Promise.all([params, searchParams]);

  // Validé en amont : un id malformé donne un 404 avant toute requête.
  const classId = validateUUID(rawClassId);

  const [classResult, coursesResult] = await Promise.all([
    getPersonalClassesAction({ classId }),
    getPersonalCoursesAction({ classId }),
  ]);

  // Filtrée sur classId : une seule entrée si la classe appartient à
  // l'utilisateur, aucune sinon (id valide mais étranger à son espace).
  const classData = "data" in classResult ? classResult.data?.[0] : undefined;
  if (!classData) notFound();

  const courses = "data" in coursesResult && coursesResult.data ? coursesResult.data : [];
  const feedback = getFeedback("course", query);
  const classBaseHref = `${personal.classes(slug)}/${classId}`;
  const coursesBaseHref = `${classBaseHref}/courses`;

  return (
    <main className="min-h-screen bg-background px-4 py-6 sm:px-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="space-y-4 border-b border-foreground/15 pb-4">
          <div className="flex items-center justify-between gap-4">
            <Link
              href={classBaseHref}
              aria-label={`Retour à ${classData.name}`}
              className="inline-flex min-h-9 shrink-0 items-center text-foreground/50 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
            </Link>

            <div className="flex min-w-0 items-baseline gap-2">
              <span className="shrink-0 text-xl font-medium tracking-tight text-foreground/50">
                Cours
              </span>
              <span className="text-xl text-foreground/30">·</span>
              <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">
                {classData.name}
              </h1>
            </div>
          </div>

        </header>

        <FeedbackToast error={feedback.error} status={feedback.status} />

        {courses.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xs border border-dashed border-foreground/20 px-6 py-12 text-center">
            <div className="flex size-10 items-center justify-center rounded-xs border border-foreground/15 bg-foreground/[0.03] text-foreground/50">
              <BookOpen aria-hidden="true" className="size-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground/80">Aucun cours pour cette classe</p>
              <p className="text-xs text-foreground/50">
                Ajoutez un cours pour commencer à planifier les séances.
              </p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-foreground/10 rounded-xs border border-foreground/20 bg-background">
            {courses.map((course, index) => (
              <Link
                key={course.id}
                href={`${coursesBaseHref}/${course.id}`}
                className="group/row flex min-h-12 items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-4"
              >
                <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-foreground/40">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-foreground/90 group-hover/row:text-foreground">
                  {course.name}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums text-foreground/50">
                  <Clock aria-hidden="true" className="size-3.5" />
                  {course.durationTotal}h
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-foreground/30 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground/70"
                />
              </Link>
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <CreatePCourseModal
            classId={classId}
            withGroup={classData.type === "THEMATIC"}
            className="rounded-xs"
          />
        </div>
      </div>
    </main>
  );
}