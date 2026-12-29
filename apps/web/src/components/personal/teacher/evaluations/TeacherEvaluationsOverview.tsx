import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { courseEvaluationsPath } from "@/modules/personal/paths";
import type { GetTeacherCoursesDto } from "@/services/course-teacher";
import { EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import type { GetTeacherEvaluationsDto } from "@/services/evaluation/types";
import {
  EVALUATION_SECTIONS,
  formatEvaluationDate,
  getEvaluationSection,
  getGradingProgress,
} from "@/services/evaluation/utils";

type Props = {
  slug: string;
  courses: GetTeacherCoursesDto;
  evaluations: GetTeacherEvaluationsDto;
  error?: string;
};

const rowClass =
  "flex min-h-12 items-center justify-between gap-3 border-b border-foreground/15 py-2.5";

/** Toutes les évaluations de l'enseignant ; chaque ligne mène aux routes du cours. */
export function TeacherEvaluationsOverview({ slug, courses, evaluations, error }: Props) {
  const coursesById = new Map(courses.map((course) => [course.id, course]));
  const coursePath = (course: GetTeacherCoursesDto[number]) =>
    courseEvaluationsPath(slug, course.class.id, course.id);

  return (
    <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <h1 className="text-xl font-semibold">Évaluations</h1>

        {error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : (
          <>
            {evaluations.length === 0 && (
              <p className="text-sm text-foreground/50">Aucune évaluation pour le moment.</p>
            )}

            {EVALUATION_SECTIONS.map(({ key, title }) => {
              const items = evaluations.filter((e) => getEvaluationSection(e) === key);
              if (items.length === 0) return null;
              return (
                <section key={key}>
                  <h2 className="text-sm font-medium text-foreground/50">{title}</h2>
                  <ul>
                    {items.map((evaluation) => {
                      const course = coursesById.get(evaluation.courseId);
                      if (!course) return null;
                      const { done, total } = getGradingProgress(evaluation);
                      return (
                        <li key={evaluation.id}>
                          <Link href={`${coursePath(course)}/${evaluation.id}`} className={rowClass}>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">{evaluation.title}</span>
                              <span className="block truncate text-xs text-foreground/60">
                                {course.name} · {course.class.name}
                              </span>
                              <span className="block text-xs text-foreground/60">
                                {EVALUATION_TYPE_LABELS[evaluation.type]} ·{" "}
                                {formatEvaluationDate(evaluation.datedAt)}
                              </span>
                            </span>
                            <span className="shrink-0 text-xs tabular-nums text-foreground/60">
                              {done} / {total}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}

            {/* Point d'entrée pour créer : y compris les cours sans évaluation */}
            <section>
              <h2 className="text-sm font-medium text-foreground/50">Par cours</h2>
              {courses.length === 0 ? (
                <p className="py-2 text-sm text-foreground/50">Aucun cours.</p>
              ) : (
                <ul>
                  {courses.map((course) => (
                    <li key={course.id}>
                      <Link href={coursePath(course)} className={rowClass}>
                        <span className="min-w-0 truncate text-sm">
                          {course.name} · {course.class.name}
                        </span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-foreground/40" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
