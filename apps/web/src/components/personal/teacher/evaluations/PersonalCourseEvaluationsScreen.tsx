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
    <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <header className="flex items-center justify-between gap-4">
          <Link href={courseHref} aria-label={`Retour à ${courseName}`} className="text-foreground/50">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </Link>
          <h1 className="min-w-0 truncate text-xl font-semibold">Évaluations · {courseName}</h1>
        </header>

        <Button onClick={() => openForm(null)}>
          <Plus aria-hidden="true" /> Nouvelle évaluation
        </Button>

        {error ? (
          <div className="space-y-2 text-sm">
            <p role="alert" className="text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : !evaluations ? (
          <p className="text-sm text-foreground/50">Chargement…</p>
        ) : evaluations.length === 0 ? (
          <p className="text-sm text-foreground/50">Aucune évaluation pour ce cours.</p>
        ) : (
          EVALUATION_SECTIONS.map(({ key, title }) => {
            const items = evaluations.filter((e) => getEvaluationSection(e) === key);
            if (items.length === 0) return null;
            return (
              <section key={key}>
                <h2 className="text-sm font-medium text-foreground/50">{title}</h2>
                <ul>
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
    <li className="flex items-center gap-1 border-b border-foreground/15 py-2.5">
      <Link href={href} className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{evaluation.title}</p>
        <p className="text-xs text-foreground/60">
          {EVALUATION_TYPE_LABELS[evaluation.type]} · {formatEvaluationDate(evaluation.datedAt)} ·{" "}
          {formatCoefficient(evaluation.coefficient)}
        </p>
        <p className="text-xs text-foreground/60 tabular-nums">
          {done} / {total} saisies{average !== null && ` · moyenne ${formatAverage(average)}`}
        </p>
      </Link>
      <Button variant="ghost" size="icon" onClick={onEdit} aria-label={`Modifier ${evaluation.title}`}>
        <Pencil />
      </Button>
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
          <Button variant="ghost" size="icon" aria-label={`Supprimer ${evaluation.title}`}>
            <Trash2 />
          </Button>
        }
      />
    </li>
  );
}
