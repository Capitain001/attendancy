import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { courseEvaluationsPath } from "@/modules/personal/paths";
import type { GetTeacherCoursesDto } from "@/services/course-teacher";
import type { GetTeacherEvaluationsDto } from "@/services/evaluation/types";
import { getEvaluationSection } from "@/services/evaluation/utils";

type Props = {
  slug: string;
  courses: GetTeacherCoursesDto;
  evaluations: GetTeacherEvaluationsDto;
  error?: string;
};

function countLabel(count: number) {
  if (count === 0) return "Aucune évaluation";
  return `${count} évaluation${count > 1 ? "s" : ""}`;
}

/** Les cours de l'enseignant, groupés par classe ; chaque ligne mène aux évaluations du cours. */
export function TeacherEvaluationsOverview({ slug, courses, evaluations, error }: Props) {
  const classes = new Map<string, { name: string; courses: GetTeacherCoursesDto[number][] }>();
  for (const course of courses) {
    const group = classes.get(course.class.id) ?? { name: course.class.name, courses: [] };
    group.courses.push(course);
    classes.set(course.class.id, group);
  }
  const groups = [...classes].sort(([, a], [, b]) => a.name.localeCompare(b.name, "fr"));

  return (
    <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <h1 className="text-xl font-semibold">Évaluations</h1>

        {error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-foreground/50">Aucun cours.</p>
        ) : (
          groups.map(([classId, group]) => (
            <section key={classId}>
              <h2 className="text-xs font-medium uppercase tracking-wider text-foreground/50">
                {group.name}
              </h2>
              <ul className="divide-y divide-foreground/15">
                {group.courses.map((course) => {
                  const items = evaluations.filter((e) => e.courseId === course.id);
                  const toGrade = items.filter((e) => getEvaluationSection(e) === "toGrade").length;
                  return (
                    <li key={course.id}>
                      <Link
                        href={courseEvaluationsPath(slug, classId, course.id)}
                        className="flex min-h-14 items-center justify-between gap-3 py-2.5"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{course.name}</span>
                          <span className="block text-xs text-foreground/60">
                            {countLabel(items.length)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-xs text-foreground/60">
                          {toGrade > 0 && `${toGrade} à noter`}
                          <ChevronRight aria-hidden="true" className="size-4 text-foreground/40" />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </main>
  );
}