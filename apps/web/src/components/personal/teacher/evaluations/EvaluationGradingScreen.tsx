//apps\web\src\components\personal\teacher\evaluations\EvaluationGradingScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useEvaluationGrading } from "@/hooks/data/evaluation/use-evaluation-grading";
import { useWarnBeforeUnload } from "@/hooks/utils/use-warn-before-unload";
import { getGradeError } from "@/services/evaluation/policy";
import {
  buildChangedGradeEntries,
  buildGradeSheetRows,
  formatEvaluationDate,
  type GradeDraft,
} from "@/services/evaluation/utils";
import { StudentGradeRow } from "./StudentGradeRow";

export function EvaluationGradingScreen({ evaluationId, backHref }: { evaluationId: string; backHref: string }) {
  const router = useRouter();
  const { evaluation, error, refetch, saveGrades, isSaving } = useEvaluationGrading(evaluationId);
  // Seules les lignes touchées ont un brouillon
  const [drafts, setDrafts] = useState<Record<string, GradeDraft>>({});

  const rows = evaluation ? buildGradeSheetRows(evaluation) : [];
  const changes = buildChangedGradeEntries(rows, drafts);
  const isDirty = changes.length > 0;
  const isInvalid = changes.some((c) => getGradeError(c, evaluation?.maxScore ?? 0) !== null);
  useWarnBeforeUnload(isDirty);

  const handleSave = async () => {
    try {
      await saveGrades(changes);
      setDrafts({});
    } catch {
      // Toast déjà affiché par le hook : la saisie est conservée
    }
  };

  const backIcon = <ArrowLeft aria-hidden="true" className="size-4" />;

  return (
    <main className="min-h-screen bg-background px-4 pt-4 pb-24 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <header className="flex items-center justify-between gap-4">
          {isDirty ? (
            <ConfirmDialog
              destructive
              title="Quitter sans enregistrer ?"
              description="Les notes saisies seront perdues."
              confirmLabel="Quitter"
              onConfirm={() => router.push(backHref)}
              trigger={<button type="button" aria-label="Retour aux évaluations">{backIcon}</button>}
            />
          ) : (
            <Link href={backHref} aria-label="Retour aux évaluations">{backIcon}</Link>
          )}
          <h1 className="min-w-0 truncate text-xl font-semibold">{evaluation?.title ?? "Notes"}</h1>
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
            <p className="text-sm text-foreground/60">
              {formatEvaluationDate(evaluation.datedAt)} · sur {evaluation.maxScore}
            </p>
            {rows.length === 0 && <p className="text-sm text-foreground/50">Aucun étudiant inscrit.</p>}
            <ul>
              {rows.map((row) => (
                <StudentGradeRow
                  key={row.enrollmentId}
                  row={row}
                  draft={drafts[row.enrollmentId] ?? row.initial}
                  maxScore={evaluation.maxScore}
                  onChange={(draft) => setDrafts((current) => ({ ...current, [row.enrollmentId]: draft }))}
                />
              ))}
            </ul>
            <Button className="w-full" onClick={handleSave} disabled={!isDirty || isInvalid || isSaving}>
              {isSaving ? "Enregistrement…" : `Enregistrer${isDirty ? ` (${changes.length})` : ""}`}
            </Button>
          </>
        )}
      </div>
    </main>
  );
}
