"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useCourseEvaluations } from "@/hooks/data/evaluation/use-course-evaluations";
import { EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import {
  EVALUATION_SECTIONS,
  computeClassAverage,
  formatAverage,
  formatCoefficient,
  formatEvaluationDate,
  getEvaluationSection,
  getGradingProgress,
  type CourseEvaluation,
} from "@/services/evaluation/utils";
import type { CreateEvaluationOutput } from "@/services/evaluation/validation";
import { EvaluationFormSheet } from "./EvaluationFormSheet";

type Props = { courseId: string; courseName: string; courseHref: string; basePath: string };

export function PersonalCourseEvaluationsScreen({ courseId, courseName, courseHref, basePath }: Props) {
  const { evaluations, error, refetch, save, isSaving, remove } = useCourseEvaluations(courseId);
  const [editing, setEditing] = useState<CourseEvaluation | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const openForm = (evaluation: CourseEvaluation | null) => {
    setEditing(evaluation);
    setIsFormOpen(true);
  };

  const handleSubmit = async ({ courseId: id, ...data }: CreateEvaluationOutput) => {
    try {
      await save(editing ? { evaluationId: editing.id, data } : { courseId: id, ...data });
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
                      onEdit={() => openForm(evaluation)}
                      onDelete={() => remove(evaluation.id)}
                    />
                  ))}
                </ul>
              </section>
            );
          })
        )}

        <div className="flex justify-end">
          <Button onClick={() => openForm(null)} className="rounded-xs">
            <Plus aria-hidden="true" className="size-4" />
            Nouvelle évaluation
          </Button>
        </div>
      </div>

      <EvaluationFormSheet
        courseId={courseId}
        evaluation={editing}
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        isSaving={isSaving}
        onSubmit={handleSubmit}
      />
    </main>
  );
}

function EvaluationRow({
  evaluation,
  href,
  onEdit,
  onDelete,
}: {
  evaluation: CourseEvaluation;
  href: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { done, total } = getGradingProgress(evaluation);
  const average = computeClassAverage(evaluation.grades, evaluation.maxScore);
  const lost = evaluation.grades.length;

  return (
    <li className="group/row flex items-center gap-2 px-1 py-3 transition-colors hover:bg-foreground/[0.03] sm:px-2">
      <Link href={href} className="min-w-0 flex-1 space-y-0.5 focus-visible:outline-none">
        <p className="truncate text-sm font-medium text-foreground/90 group-hover/row:text-foreground">
          {evaluation.title}
        </p>
        <p className="text-xs text-foreground/50">
          {EVALUATION_TYPE_LABELS[evaluation.type]} · {formatEvaluationDate(evaluation.datedAt)} ·{" "}
          {formatCoefficient(evaluation.coefficient)}
        </p>
        <p className="font-mono text-xs tabular-nums text-foreground/50">
          {done}/{total} saisies{average !== null && ` · moy. ${formatAverage(average)}`}
        </p>
      </Link>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Modifier ${evaluation.title}`}
          className="inline-flex size-8 items-center justify-center rounded-xs text-foreground/45 transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Pencil aria-hidden="true" className="size-3.5" />
        </button>
        <ConfirmDialog
          destructive
          title={`Supprimer « ${evaluation.title} » ?`}
          description={
            lost === 0
              ? "Aucune note ne sera perdue."
              : `${lost} ${lost > 1 ? "saisies seront définitivement perdues" : "saisie sera définitivement perdue"}.`
          }
          confirmLabel="Supprimer"
          onConfirm={onDelete}
          trigger={
            <button
              type="button"
              aria-label={`Supprimer ${evaluation.title}`}
              className="inline-flex size-8 items-center justify-center rounded-xs text-foreground/45 transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
            </button>
          }
        />
      </div>
    </li>
  );
}