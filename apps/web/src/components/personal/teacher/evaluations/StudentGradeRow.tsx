// apps/web/src/components/personal/teacher/evaluations/StudentGradeRow.tsx
"use client";

import { StudentAvatar } from "@/components/personal/teacher/student/StudentAvatar";
import type { GradeSheetRow } from "@/services/evaluation/utils";

type Props = {
  row: GradeSheetRow;
  maxScore: number;
  onSelect: () => void;
};

/** Résultat à droite du nom : la forme suffit, sans libellé de statut visible. */
function RowResult({ row, maxScore }: Pick<Props, "row" | "maxScore">) {
  const { status, score } = row.initial;

  // Absent : rien à afficher (le texte reste pour les lecteurs d'écran)
  if (status === "ABSENT") return <span className="sr-only">Absent</span>;

  // Dispensé : grisé, comme désactivé
  if (status === "EXCUSED") {
    return (
      <>
        <span aria-hidden="true" className="text-foreground/25">-/-</span>
        <span className="sr-only">Dispensé</span>
      </>
    );
  }

  // Aucune donnée : placeholder estompé
  if (!score) {
    return (
      <>
        <span aria-hidden="true" className="text-foreground/35">– / {maxScore}</span>
        <span className="sr-only">Aucune note</span>
      </>
    );
  }

  return <span className="text-foreground">{score.replace(".", ",")} / {maxScore}</span>;
}

export function StudentGradeRow({ row, maxScore, onSelect }: Props) {
  return (
    <li>
      {/* Toute la ligne ouvre le sheet, y compris pour un absent ou un dispensé */}
      <button
        type="button"
        onClick={onSelect}
        aria-haspopup="dialog"
        className="flex w-full items-center gap-2.5 rounded-xs py-3 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <StudentAvatar user={row.user} className="size-7 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground/90">{row.name}</span>
        <span className="shrink-0 font-mono text-sm tabular-nums">
          <RowResult row={row} maxScore={maxScore} />
        </span>
      </button>
    </li>
  );
}
