//apps\web\src\components\personal\teacher\evaluations\EvaluationGradingScreen.tsx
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
  formatCoefficient,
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

  return (
    <main className="min-h-screen bg-background px-4 pt-4 pb-24 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <header className="flex items-center justify-between gap-4">
          <Link href={backHref} aria-label="Retour aux évaluations">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </Link>
          <div className="flex min-w-0 items-center gap-1">
            <h1 className="min-w-0 truncate text-xl font-semibold">{evaluation?.title ?? "Notes"}</h1>
            {evaluation?.isLocked && (
              <span className="shrink-0 text-xs text-foreground/50">lecture seule</span>
            )}
            {evaluation && !evaluation.isLocked && (
              <EvaluationActionsMenu evaluation={evaluation} onDeleted={() => router.replace(backHref)} />
            )}
          </div>
        </header>

        {error ? (
          <div className="space-y-2 text-sm">
            <p role="alert" className="text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : !evaluation ? (
          <p className="text-sm text-foreground/50">Chargement…</p>
        ) : (
          <>
            <div className="space-y-0.5 text-sm text-foreground/60">
              <p>
                {EVALUATION_TYPE_LABELS[evaluation.type]} · {formatEvaluationDate(evaluation.datedAt)} ·{" "}
                {formatCoefficient(evaluation.coefficient)}
              </p>
              {progress && progress.total > 0 && (
                <p className="font-mono text-xs tabular-nums">
                  {progress.done === progress.total && average !== null
                    ? `moy. ${formatAverage(average)}`
                    : `${progress.done}/${progress.total}`}
                </p>
              )}
            </div>
            {rows.length === 0 && <p className="text-sm text-foreground/50">Aucun étudiant inscrit.</p>}
            <ul>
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
          </>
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
