// src/components/teacher/students/StudentEvaluationsSection.tsx
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import {
    buildTeacherStudentEvaluations,
    formatAverage,
    formatCoefficient,
    formatEvaluationDate,
    formatGradeResult,
} from "@/services/evaluation/utils";
import { StudentSectionHeader } from "./StudentSectionHeader";

type EvaluationSummary = ReturnType<typeof buildTeacherStudentEvaluations>;

export function StudentEvaluationsSection({
    summary,
    isPending,
    error,
    onRetry,
    onBack,
}: {
    summary: EvaluationSummary;
    isPending: boolean;
    error: string | null;
    onRetry: () => void;
    onBack: () => void;
}) {
    return (
        <section className="flex flex-col gap-6 px-4 pt-2 pb-6">
            <StudentSectionHeader title="Évaluations" onBack={onBack} />

            {isPending ? (
                <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-3">
                    <Skeleton className="h-12 rounded-xs" />
                    <Skeleton className="h-32 rounded-xs" />
                </div>
            ) : error ? (
                <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
                    <p className="text-sm text-destructive">{error}</p>
                    <Button type="button" variant="outline" className="rounded-xs" onClick={onRetry}>
                        Réessayer
                    </Button>
                </div>
            ) : summary.evaluations.length === 0 ? (
                <p className="border-t border-foreground/15 py-8 text-center text-sm text-foreground/50">
                    Aucune évaluation pour le moment.
                </p>
            ) : (
                <EvaluationsContent {...summary} />
            )}
        </section>
    );
}

function EvaluationsContent({ average, counted, isBelow, evaluations }: EvaluationSummary) {
    return (
        <>
            <div className="flex items-baseline justify-between">
                <span
                    className={`text-3xl font-semibold tabular-nums ${isBelow ? "text-destructive" : "text-foreground"}`}
                >
                    {average === null ? "—" : formatAverage(average)}
                </span>
                <span className="font-mono text-xs tabular-nums text-foreground/50">
                    {counted} note{counted > 1 ? "s" : ""} comptée{counted > 1 ? "s" : ""}
                </span>
            </div>

            <ul className="divide-y divide-foreground/15 border-t border-foreground/15 text-sm">
                {evaluations.map(({ id, title, type, datedAt, coefficient, maxScore, grade }) => (
                    <li key={id} className="flex flex-col gap-1 py-3">
                        <div className="flex items-baseline justify-between gap-4">
                            <p className="min-w-0 truncate text-foreground/90">{title}</p>
                            <span className="shrink-0 font-medium tabular-nums">
                                {formatGradeResult(grade, maxScore)}
                            </span>
                        </div>
                        <p className="text-xs text-foreground/50">
                            {EVALUATION_TYPE_LABELS[type]} · {formatEvaluationDate(datedAt)} ·{" "}
                            {formatCoefficient(coefficient)}
                        </p>
                        {grade?.comment && (
                            <details className="text-xs text-foreground/75">
                                <summary className="cursor-pointer text-foreground/50">Commentaire</summary>
                                <p className="mt-1 whitespace-pre-line">{grade.comment}</p>
                            </details>
                        )}
                    </li>
                ))}
            </ul>
        </>
    );
}
