// apps/web/src/components/personal/teacher/evaluations/StudentGradeSheet.tsx
"use client";

import { useState, type FormEvent } from "react";

import { StudentAvatar } from "@/components/personal/teacher/student/StudentAvatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useWarnBeforeUnload } from "@/hooks/utils/use-warn-before-unload";
import { getGradeError } from "@/services/evaluation/policy";
import { GRADE_STATUS_LABELS } from "@/services/evaluation/constants";
import {
  buildChangedGradeEntries,
  formatEvaluationDate,
  toGradeEntry,
  type GradeDraft,
  type GradeSheetRow,
} from "@/services/evaluation/utils";
import type { GradeEntryInput } from "@/services/evaluation/validation";

/** Seuls statuts choisis à la main : « Noté » et « En attente » se déduisent de la note. */
const MANUAL_STATUSES = ["ABSENT", "EXCUSED"] as const;

type Props = {
  row: GradeSheetRow;
  evaluation: { title: string; datedAt: Date; maxScore: number };
  open: boolean;
  isSaving: boolean;
  onSave: (grades: GradeEntryInput[]) => Promise<void>;
  onClose: () => void;
};

export function StudentGradeSheet({ row, evaluation, open, isSaving, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<GradeDraft>(row.initial);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Vide si rien n'a changé : on ne crée pas de note pour un étudiant non touché
  const changes = buildChangedGradeEntries([row], { [row.enrollmentId]: draft });
  const isDirty = changes.length > 0;
  const error = getGradeError(toGradeEntry(row.enrollmentId, draft), evaluation.maxScore);
  const isScoreLocked = draft.status === "ABSENT" || draft.status === "EXCUSED";
  useWarnBeforeUnload(open && isDirty);

  const handleOpenChange = (next: boolean) => {
    // Pas de fermeture pendant l'enregistrement
    if (next || isSaving) return;
    if (isDirty) setConfirmOpen(true);
    else onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isDirty || error || isSaving) return;
    setSaveError(null);
    try {
      await onSave(changes);
      onClose();
    } catch (cause) {
      // Le sheet reste ouvert : la saisie est conservée
      setSaveError(cause instanceof Error ? cause.message : "Enregistrement impossible.");
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={handleOpenChange}>
        {/* Même gabarit que TeacherScheduleDetailSheet : pleine largeur sur mobile */}
        <SheetContent side="right" className="flex w-full flex-col gap-6 overflow-y-auto px-6 py-2 sm:max-w-md">
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-16">
            {/* En-tête : avatar et nom (marge à droite pour la croix) */}
            <SheetHeader className="flex-row items-center gap-3 p-0 pt-2 pr-8 text-left">
              <StudentAvatar user={row.user} className="size-7 shrink-0" />
              <SheetTitle className="min-w-0 truncate text-2xl font-semibold tracking-tight text-foreground">
                {row.name}
              </SheetTitle>
              <SheetDescription className="sr-only">Saisie de la note</SheetDescription>
            </SheetHeader>

            {/* Liste d'informations épurée, saisie comprise */}
            <div className="flex flex-col divide-y divide-border text-sm">
              <Row label="Évaluation" value={evaluation.title} />
              <Row label="Date" value={formatEvaluationDate(evaluation.datedAt)} />

              <label className="flex items-center justify-between gap-4 py-3">
                <span className="text-muted-foreground">Note</span>
                <span className="flex items-center gap-2 font-mono tabular-nums">
                  <input
                    inputMode="decimal"
                    placeholder="–"
                    value={draft.score}
                    disabled={isScoreLocked}
                    // Une note saisie donne « Noté », un champ vide « En attente »
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        score: e.target.value,
                        status: e.target.value.trim() ? "GRADED" : "PENDING",
                      })
                    }
                    className="w-20 bg-transparent text-right text-xl font-medium text-foreground placeholder:text-foreground/35 focus:outline-none disabled:opacity-40"
                  />
                  <span className="text-muted-foreground">/ {evaluation.maxScore}</span>
                </span>
              </label>

              {/* Bascules exclusives : un second clic désactive le statut */}
              <div className="flex justify-end gap-1.5 py-3">
                {MANUAL_STATUSES.map((status) => {
                  const isActive = draft.status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={isActive}
                      // Activer ou désactiver un statut vide la note
                      onClick={() => setDraft({ ...draft, status: isActive ? "PENDING" : status, score: "" })}
                      className={`rounded-xs border px-3 py-1.5 text-xs font-medium transition-colors ${
                        isActive
                          ? "border-foreground bg-foreground text-background"
                          : "border-foreground/15 text-foreground/65 hover:border-foreground/30 hover:text-foreground"
                      }`}
                    >
                      {GRADE_STATUS_LABELS[status]}
                    </button>
                  );
                })}
              </div>

              <textarea
                aria-label="Commentaire"
                placeholder="Ajouter un commentaire…"
                rows={4}
                value={draft.comment}
                onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
                className="w-full resize-none bg-transparent py-3 text-foreground placeholder:text-foreground/35 focus:outline-none"
              />
            </div>

            <div className="mt-auto space-y-3 pb-4">
              {(error ?? saveError) && (
                <p role="alert" className="text-xs text-destructive">
                  {error ?? saveError}
                </p>
              )}
              <button
                type="submit"
                disabled={!isDirty || Boolean(error) || isSaving}
                className="inline-flex h-9 w-full items-center justify-center rounded-xs bg-foreground px-4 text-xs font-medium text-background transition-opacity disabled:opacity-50"
              >
                {isSaving ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Confirmation avant de perdre une saisie */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fermer sans enregistrer ?</AlertDialogTitle>
            <AlertDialogDescription>La saisie sera perdue.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuer la saisie</AlertDialogCancel>
            <AlertDialogAction onClick={onClose} className="bg-destructive text-white hover:bg-destructive/90">
              Fermer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate font-medium text-foreground">{value}</span>
    </div>
  );
}