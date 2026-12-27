import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BookOpen, ChevronRight, Clock } from "lucide-react";

import { personal } from "@/modules/personal/paths";
import { getPersonalCoursesAction } from "@/features/personal/services/course";

export const metadata: Metadata = {
  title: "Mes cours | Attendancy",
  robots: { index: false, follow: false },
};

interface TeacherCoursesPageProps {
  params: Promise<{ slug: string }>;
}

export default async function TeacherCoursesPage({ params }: TeacherCoursesPageProps) {
  await connection();
  const { slug } = await params;
  const result = await getPersonalCoursesAction();
  const courses = "data" in result && result.data ? result.data : [];
  const error = "error" in result ? result.error : null;

  return (
    <main className="bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="flex items-baseline justify-between gap-4">
          <h1 className="text-xl font-semibold text-foreground">Mes cours</h1>
          {!error && (
            <p className="rounded-xs bg-muted/40 px-2 py-0.5 font-mono text-xs tabular-nums text-foreground/75">
              {courses.length}
            </p>
          )}
        </header>

        {error ? (
          <p
            role="alert"
            className="rounded-xs border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            Impossible de charger les cours : {error}
          </p>
        ) : courses.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xs border border-dashed border-foreground/20 px-6 py-12 text-center">
            <BookOpen aria-hidden="true" className="size-5 text-foreground/50" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground/80">
                Aucun cours pour le moment
              </p>
              <p className="text-xs text-foreground/50">
                Les cours de vos classes apparaîtront ici.
              </p>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-foreground/15 border-y border-foreground/15">
            {courses.map((course, index) => (
              <li key={course.id}>
                <Link
                  href={`${personal.classes(slug)}/${course.classId}/courses/${course.id}`}
                  className="group/row flex min-h-12 items-center gap-3 px-1 py-3 text-sm transition-colors hover:bg-foreground/[0.03] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-foreground sm:px-2"
                >
                  <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-foreground/45">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground/90 group-hover/row:text-foreground">
                    {course.name}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums text-foreground/50">
                    <Clock aria-hidden="true" className="size-3.5" />
                    {course.durationDone ?? 0}/{course.durationTotal ?? 0}h
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-foreground/35 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}