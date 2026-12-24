// src/components/session/closing/SessionClosingView.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AttendanceSkeleton } from "../attendance-list/AttendanceSkeleton";
import { AttendanceTable } from "../attendance-list/AttendanceTable";
import type { AttendanceRow } from "../attendance-list/helpers/buildAttendanceRows";
import { ClosingStudentDrawer } from "./ClosingStudentDrawer";
import { ClosingStudentList } from "./ClosingStudentList";
import { CourseEndIntro } from "./CourseEndIntro";
import { buildChangedNotes } from "./helpers/buildChangedNotes";
import { resolveAbsentStudents } from "./helpers/resolveAbsentStudents";
import { resolveExcusedStudents } from "./helpers/resolveExcusedStudents";
import type { ClosingChoices, ClosingSchedule, ClosingStudent } from "./types";

interface SessionClosingViewProps {
  /** Absent tant que la séance n'est pas chargée. */
  schedule: ClosingSchedule | undefined;
  rows: AttendanceRow[];
  /** Absent tant que la liste des attendus n'est pas chargée. */
  students: ClosingStudent[] | undefined;
  excludedIds: ReadonlySet<string>;
  onToggleExcluded: (attendanceId: string) => void;
  onResetExcluded: () => void;
  /** Relit les attendus avant de décider : un scan a pu arriver entre-temps. `null` si la lecture échoue. */
  refreshStudents: () => Promise<ClosingStudent[] | null>;
  onSubmit: (choices: ClosingChoices) => void;
  isLoading: boolean;
  isSubmitting: boolean;
}

/**
 * Écran de fin de cours, sans aucune donnée serveur : l'annonce, la liste des scans,
 * puis les absents et les excusés. Aucune sortie ni retour en arrière : la clôture doit aboutir.
 * Aucun retour à la liste une fois validée. L'étape vit en mémoire : un rechargement repart de la liste.
 */
export function SessionClosingView({
  schedule,
  rows,
  students,
  excludedIds,
  onToggleExcluded,
  onResetExcluded,
  refreshStudents,
  onSubmit,
  isLoading,
  isSubmitting,
}: SessionClosingViewProps) {
  const [step, setStep] = useState<"intro" | "list" | "recap">("intro");
  const [presentIds, setPresentIds] = useState<ReadonlySet<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);

  const absents = resolveAbsentStudents(students ?? [], excludedIds);
  const excused = resolveExcusedStudents(students ?? []);
  const selected = [...absents, ...excused].find((student) => student.studentId === selectedId);
  const isSelectedExcused = selected?.status === "EXCUSED";
  const isSelectedPresent = selected ? presentIds.has(selected.studentId) : false;
  const hasRecap = absents.length > 0 || excused.length > 0;
  const isBusy = isAdvancing || isSubmitting;

  const submit = (expected: ClosingStudent[]) =>
    onSubmit({ presentStudentIds: [...presentIds], notes: buildChangedNotes(expected, notes) });

  const validateList = async () => {
    setIsAdvancing(true);
    const fresh = await refreshStudents();
    setIsAdvancing(false);
    if (!fresh) return;
    const needsRecap = resolveAbsentStudents(fresh, excludedIds).length + resolveExcusedStudents(fresh).length > 0;
    if (needsRecap) setStep("recap");
    else submit(fresh);
  };

  const select = (studentId: string) => {
    setSelectedId(studentId);
    setIsDrawerOpen(true);
  };

  const togglePresent = (studentId: string) =>
    setPresentIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(studentId)) next.add(studentId);
      return next;
    });

  return (
    <div className="flex h-full max-h-dvh min-h-0 w-full flex-1 flex-col bg-background">
      {step === "intro" ? (
        schedule ? (
          <CourseEndIntro schedule={schedule} onContinue={() => setStep("list")} />
        ) : (
          <div className="p-4">
            <AttendanceSkeleton />
          </div>
        )
      ) : step === "list" ? (
        <>
          <header className="flex h-14 shrink-0 items-center border-b border-border px-4">
            <h1 className="text-base font-semibold">Présences</h1>
          </header>
          {isLoading ? (
            <div className="p-4">
              <AttendanceSkeleton />
            </div>
          ) : (
            <AttendanceTable
              className="min-h-0 flex-1"
              rows={rows}
              excludedIds={excludedIds}
              onToggle={onToggleExcluded}
              onResetExcluded={onResetExcluded}
              footerAction={
                <Button size="sm" className="h-8 rounded-xs px-4 text-xs" disabled={isBusy || !students} onClick={validateList}>
                  {students && !hasRecap ? "Valider" : "Suivant"}
                </Button>
              }
            />
          )}
        </>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {absents.length > 0 && (
              <section>
                <header className="flex h-14 items-center gap-2 border-b border-border px-4">
                  <h1 className="text-base font-semibold">Absents</h1>
                  <span className="text-sm tabular-nums text-muted-foreground">{absents.length - presentIds.size}</span>
                </header>
                <ClosingStudentList students={absents} presentIds={presentIds} onSelect={select} />
              </section>
            )}
            {excused.length > 0 && (
              <section>
                <header className="flex h-14 items-center gap-2 border-b border-border px-4">
                  <h2 className="text-base font-semibold">Excusés</h2>
                  <span className="text-sm tabular-nums text-muted-foreground">{excused.length}</span>
                </header>
                <ClosingStudentList students={excused} onSelect={select} />
              </section>
            )}
          </div>
          <footer className="shrink-0 border-t border-border p-3">
            <Button className="h-12 w-full" disabled={isBusy} onClick={() => submit(students ?? [])}>
              {isSubmitting ? "Validation…" : "Valider"}
            </Button>
          </footer>
        </>
      )}

      <ClosingStudentDrawer
        student={selected}
        open={isDrawerOpen}
        onOpenChange={setIsDrawerOpen}
        statusLabel={isSelectedExcused ? "Excusé" : isSelectedPresent ? "Présent" : "Absent"}
      >
        {selected && isSelectedExcused ? (
          <div className="w-full space-y-1 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">Permission acceptée</p>
            <p className="text-sm">{selected.permissionReason || "Motif non précisé"}</p>
          </div>
        ) : (
          selected && (
            <>
              <Textarea
                value={notes[selected.studentId] ?? selected.note}
                onChange={(event) => setNotes((previous) => ({ ...previous, [selected.studentId]: event.target.value }))}
                maxLength={500}
                disabled={isSubmitting}
                placeholder="Ajouter une note"
                aria-label="Note"
                className="min-h-24 text-base sm:text-sm"
              />
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={isSubmitting}
                onClick={() => togglePresent(selected.studentId)}
              >
                {isSelectedPresent ? "Remettre absent" : "Marquer présent"}
              </Button>
            </>
          )
        )}
      </ClosingStudentDrawer>
    </div>
  );
}
