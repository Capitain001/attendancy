// apps/web/src/components/personal/teacher/evaluations/EvaluationGradingScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";
import { input } from "@attendancy/ui/styles";

import { Button } from "@/components/ui/button";
import { useEvaluationGrading } from "@/hooks/data/evaluation/use-evaluation-grading";
import { EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import {
  buildGradeSheetRows,
  computeClassAverage,
  formatAverage,
  formatEvaluationDate,
  getGradingProgress,
  type GradeSheetRow,
} from "@/services/evaluation/utils";
import { EvaluationActionsMenu } from "./EvaluationActionsMenu";
import { StudentGradeRow } from "./StudentGradeRow";
import { StudentGradeSheet } from "./StudentGradeSheet";

const STUDENT_FILTERS = [
  { value: "all", label: "Tous", match: () => true },
  { value: "graded", label: "Notés", match: ({ initial }: GradeSheetRow) => !initial.isExcused && initial.score !== "" },
  { value: "missing", label: "Sans note", match: ({ initial }: GradeSheetRow) => !initial.isExcused && initial.score === "" },
  { value: "excused", label: "Dispensés", match: ({ initial }: GradeSheetRow) => initial.isExcused },
] as const;

type StudentFilter = (typeof STUDENT_FILTERS)[number]["value"];

// Recherche insensible à la casse et aux accents.
const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export function EvaluationGradingScreen({ evaluationId, backHref }: { evaluationId: string; backHref: string }) {
  const { evaluation, error, refetch, saveGrades, isSaving } = useEvaluationGrading(evaluationId);
  // Étudiant affiché dans le sheet. `opening` repart d'une saisie neuve à chaque ouverture,
  // et `open` est séparé de l'identifiant pour laisser jouer l'animation de fermeture.
  const [selection, setSelection] = useState({ id: "", opening: 0, open: false });

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StudentFilter>("all");

  const router = useRouter();

  const progress = evaluation ? getGradingProgress(evaluation) : null;
  const average = evaluation ? computeClassAverage(evaluation.grades, evaluation.maxScore) : null;
  const rows = evaluation ? buildGradeSheetRows(evaluation) : [];
  const selected = rows.find((row) => row.enrollmentId === selection.id);

  const search = normalize(query);
  const { match } = STUDENT_FILTERS.find((option) => option.value === filter) ?? STUDENT_FILTERS[0];
  // Note exacte : « 15 » ne doit pas remonter 1,5 ni 15,5. Un texte donne NaN, sans correspondance.
  const searchedScore = Number(search.replace(",", "."));
  const visibleRows = rows.filter((row) => {
    const { score, isExcused } = row.initial;
    const hasScore = !isExcused && score !== "" && Number(score) === searchedScore;
    return match(row) && (normalize(row.name).includes(search) || hasScore);
  });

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
            <dl className="grid grid-cols-2 gap-x-4 gap-y-6 border-y border-foreground/15 px-4 py-5 text-xs sm:px-6">
              <div className="flex flex-col gap-1.5">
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

              <div className="flex flex-col items-end gap-1.5">
                <dt className="text-foreground/50">Coefficient</dt>
                <dd className="font-mono font-medium tabular-nums text-foreground">
                  {evaluation.coefficient}
                </dd>
              </div>

              <div className="flex flex-col gap-1.5">
                <dt className="sr-only">Type</dt>
                <dd className="font-medium text-foreground">
                  {EVALUATION_TYPE_LABELS[evaluation.type]}
                </dd>
              </div>

              <div className="flex flex-col items-end gap-1.5">
                <dt className="sr-only">Date</dt>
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
              <section aria-labelledby="students-title" className="space-y-3 px-4 pt-2 sm:px-6">
                <h2 id="students-title" className="text-sm font-semibold text-foreground">
                  Liste des étudiants
                </h2>

                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search aria-hidden="true" className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Rechercher un nom ou une note…"
                      aria-label="Rechercher par nom ou par note"
                      className={`${input.base} w-full pl-9`}
                    />
                  </div>
                  <div className="w-36 shrink-0">
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value as StudentFilter)}
                      aria-label="Filtrer les étudiants"
                      className={`${input.base} w-full`}
                    >
                      {STUDENT_FILTERS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div
                    aria-hidden="true"
                    className="flex justify-between border-b border-foreground/15 py-2 text-xs font-medium text-foreground/50"
                  >
                    <span>Nom</span>
                    <span>Note</span>
                  </div>

                  {visibleRows.length === 0 ? (
                    <p role="status" className="py-8 text-center text-sm text-foreground/50">
                      Aucun étudiant ne correspond.
                    </p>
                  ) : (
                  <ul className="divide-y divide-foreground/15">
                    {visibleRows.map((row) => (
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
              </section>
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