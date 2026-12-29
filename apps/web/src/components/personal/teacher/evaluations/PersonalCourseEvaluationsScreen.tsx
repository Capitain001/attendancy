"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useCourseEvaluations } from "@/hooks/data/evaluation/use-course-evaluations";
import {
  EVALUATION_SECTIONS,
  computeClassAverage,
  formatAverage,
  formatEvaluationDate,
  getEvaluationSection,
  getGradingProgress,
  type CourseEvaluation,
} from "@/services/evaluation/utils";
import type { CreateEvaluationOutput } from "@/services/evaluation/validation";
import { EvaluationFormSheet } from "./EvaluationFormSheet";

type Props = { courseId: string; courseName: string; courseHref: string; basePath: string };

export function PersonalCourseEvaluationsScreen({ courseId, courseName, courseHref, basePath }: Props) {
  const { evaluations, isLocked, error, refetch, save, isSaving } = useCourseEvaluations(courseId);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const handleSubmit = async (data: CreateEvaluationOutput) => {
    try {
      await save(data);
      setIsFormOpen(false);
    } catch {
      // Toast déjà affiché par le hook : la sheet reste ouverte
    }
  };

  return (
    <main className="bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="flex items-center justify-between gap-4">
          <Link
            href={courseHref}
            aria-label={`Retour à ${courseName}`}
            className="inline-flex min-h-9 shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
          </Link>

          <div className="flex min-w-0 items-baseline gap-2">
            <span className="shrink-0 text-xl font-medium tracking-tight text-foreground/50">
              Évaluations
            </span>
            <span className="text-xl text-foreground/30">·</span>
            <h1 className="truncate text-xl font-semibold text-foreground">{courseName}</h1>
            {isLocked && <span className="shrink-0 text-xs text-foreground/50">lecture seule</span>}
          </div>
        </header>

        {error ? (
          <div className="space-y-3 rounded-xs border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
            <p role="alert" className="text-destructive">
              {error}
            </p>
            <Button variant="outline" size="sm" className="rounded-xs" onClick={() => refetch()}>
              Réessayer
            </Button>
          </div>
        ) : !evaluations ? (
          <p className="border-t border-foreground/15 py-8 text-center text-sm text-foreground/50">
            Chargement…
          </p>
        ) : evaluations.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xs border border-dashed border-foreground/20 px-6 py-12 text-center">
            <p className="text-sm font-medium text-foreground/80">
              Aucune évaluation pour ce cours
            </p>
            <p className="text-xs text-foreground/50">
              Ajoutez une évaluation pour commencer à saisir les notes.
            </p>
          </div>
        ) : (
          EVALUATION_SECTIONS.map(({ key, title }) => {
            const items = evaluations.filter((e) => getEvaluationSection(e) === key);
            if (items.length === 0) return null;
            return (
              <section key={key} className="space-y-2">
                <h2 className="text-xs font-medium text-foreground/50">{title}</h2>
                <ul className="divide-y divide-foreground/15 border-t border-foreground/15">
                  {items.map((evaluation) => (
                    <EvaluationRow
                      key={evaluation.id}
                      evaluation={evaluation}
                      href={`${basePath}/${evaluation.id}`}
                    />
                  ))}
                </ul>
              </section>
            );
          })
        )}

        {/* Rien tant que la clôture n'est pas connue */}
        {evaluations && !isLocked && (
          <div className="flex justify-end">
            <Button onClick={() => setIsFormOpen(true)} className="rounded-xs">
              <Plus aria-hidden="true" className="size-4" />
              Nouvelle évaluation
            </Button>
          </div>
        )}
      </div>

      <EvaluationFormSheet
        courseId={courseId}
        evaluation={null}
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        isSaving={isSaving}
        onSubmit={handleSubmit}
      />
    </main>
  );
}

/** Juste de quoi choisir : le reste est dans le détail. */
function EvaluationRow({ evaluation, href }: { evaluation: CourseEvaluation; href: string }) {
  const section = getEvaluationSection(evaluation);
  const { done, total } = getGradingProgress(evaluation);
  const average = computeClassAverage(evaluation.grades, evaluation.maxScore);

  return (
    <li>
      <Link
        href={href}
        className="flex items-center justify-between gap-3 px-1 py-3 transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-2"
      >
        <span className="min-w-0 space-y-0.5">
          <span className="block truncate text-sm font-medium text-foreground/90">{evaluation.title}</span>
          <span className="block text-xs text-foreground/50">{formatEvaluationDate(evaluation.datedAt)}</span>
        </span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-foreground/50">
          {section === "toGrade" && `${done}/${total}`}
          {section === "graded" && average !== null && `moy. ${formatAverage(average)}`}
        </span>
      </Link>
    </li>
  );
}
