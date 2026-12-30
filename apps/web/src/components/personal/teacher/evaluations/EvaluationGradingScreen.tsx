// apps/web/src/components/personal/teacher/evaluations/EvaluationGradingScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useEvaluationGrading } from "@/hooks/data/evaluation/use-evaluation-grading";
import { EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import {
  buildGradeSheetRows,
  computeClassAverage,
  formatAverage,
  formatEvaluationDate,
  getGradingProgress,
} from "@/services/evaluation/utils";
import { EvaluationActionsMenu } from "./EvaluationActionsMenu";
import { StudentGradeRow } from "./StudentGradeRow";
import { StudentGradeSheet } from "./StudentGradeSheet";

export function EvaluationGradingScreen({ evaluationId, backHref }: { evaluationId: string; backHref: string }) {
  const { evaluation, error, refetch, saveGrades, isSaving } = useEvaluationGrading(evaluationId);
  // Étudiant affiché dans le sheet. `opening` repart d'une saisie neuve à chaque ouverture,
  // et `open` est séparé de l'identifiant pour laisser jouer l'animation de fermeture.
  const [selection, setSelection] = useState({ id: "", opening: 0, open: false });

  const router = useRouter();

  const progress = evaluation ? getGradingProgress(evaluation) : null;
  const average = evaluation ? computeClassAverage(evaluation.grades, evaluation.maxScore) : null;
  const rows = evaluation ? buildGradeSheetRows(evaluation) : [];
  const selected = rows.find((row) => row.enrollmentId === selection.id);

  const isCompleted =
    progress && progress.total > 0 && progress.done === progress.total && average !== null;

  return (
    <main className="bg-background pt-4 pb-24">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="flex items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href={backHref}
            aria-label="Retour aux évaluations"
            className="inline-flex min-h-9 shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="min-w-0 truncate text-xl font-semibold text-foreground">
              {evaluation?.title ?? "Notes"}
            </h1>
            {evaluation?.isLocked && (
              <span className="shrink-0 text-xs text-foreground/50">Lecture seule</span>
            )}
            {evaluation && !evaluation.isLocked && (
              <EvaluationActionsMenu evaluation={evaluation} onDeleted={() => router.replace(backHref)} />
            )}
          </div>
        </header>

        {error ? (
          <div className="mx-4 space-y-3 rounded-xs border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm sm:mx-6">
            <p role="alert" className="text-destructive">{error}</p>
            <Button variant="outline" size="sm" className="rounded-xs" onClick={() => refetch()}>
              Réessayer
            </Button>
          </div>
        ) : !evaluation ? (
          <p className="border-t border-foreground/15 px-4 py-8 text-center text-sm text-foreground/50 sm:px-6">
            Chargement…
          </p>
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-foreground/15 px-4 py-3 text-xs sm:px-6">
              <div className="flex flex-col gap-0.5">
                <dt className="text-foreground/50">
                  {isCompleted ? "Moyenne" : "Saisies"}
                </dt>
                <dd className="font-mono font-medium tabular-nums text-foreground">
                  {progress && progress.total > 0
                    ? isCompleted
                      ? formatAverage(average)
                      : `${progress.done} / ${progress.total}`
                    : "—"}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5">
                <dt className="text-foreground/50">Coefficient</dt>
                <dd className="font-mono font-medium tabular-nums text-foreground">
                  {evaluation.coefficient}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5">
                <dt className="text-foreground/50">Type</dt>
                <dd className="font-medium text-foreground">
                  {EVALUATION_TYPE_LABELS[evaluation.type]}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5">
                <dt className="text-foreground/50">Date</dt>
                <dd className="font-medium text-foreground">
                  {formatEvaluationDate(evaluation.datedAt)}
                </dd>
              </div>
            </dl>

            {rows.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-foreground/50 sm:px-6">
                Aucun étudiant inscrit.
              </p>
            ) : (
              <ul className="divide-y divide-foreground/15 px-4 sm:px-6">
                {rows.map((row) => (
                  <StudentGradeRow
                    key={row.enrollmentId}
                    row={row}
                    maxScore={evaluation.maxScore}
                    onSelect={() =>
                      setSelection((current) => ({
                        id: row.enrollmentId,
                        opening: current.opening + 1,
                        open: true,
                      }))
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {evaluation && selected && (
        <StudentGradeSheet
          key={selection.opening}
          row={selected}
          evaluation={evaluation}
          readOnly={evaluation.isLocked}
          open={selection.open}
          isSaving={isSaving}
          onSave={saveGrades}
          onClose={() => setSelection((current) => ({ ...current, open: false }))}
        />
      )}
    </main>
  );
}