import { Input } from "@/components/ui/input";
import { StudentAvatar } from "@/components/personal/teacher/student/StudentAvatar";
import { getGradeError } from "@/services/evaluation/policy";
import { GRADE_STATUSES, GRADE_STATUS_LABELS } from "@/services/evaluation/constants";
import { toGradeEntry, type GradeDraft, type GradeSheetRow } from "@/services/evaluation/utils";

type Props = {
  row: GradeSheetRow;
  draft: GradeDraft;
  maxScore: number;
  onChange: (draft: GradeDraft) => void;
};

export function StudentGradeRow({ row, draft, maxScore, onChange }: Props) {
  const error = getGradeError(toGradeEntry(row.enrollmentId, draft), maxScore);

  return (
    <li className="space-y-2 border-b border-foreground/15 py-3">
      <div className="flex items-center gap-2">
        <StudentAvatar user={row.user} className="size-8" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{row.name}</p>
        <Input
          inputMode="decimal"
          aria-label={`Note de ${row.name}`}
          placeholder={`/ ${maxScore}`}
          className="w-20 text-right"
          value={draft.score}
          // Saisir une note passe le statut à « Noté »
          onChange={(e) =>
            onChange({
              ...draft,
              score: e.target.value,
              status: e.target.value ? "GRADED" : "PENDING",
            })
          }
        />
        <select
          aria-label={`Statut de ${row.name}`}
          className="h-9 rounded-md border border-input bg-background px-1 text-sm"
          value={draft.status}
          onChange={(e) => {
            const status = e.target.value as GradeDraft["status"];
            onChange({ ...draft, status, score: status === "GRADED" ? draft.score : "" });
          }}
        >
          {GRADE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {GRADE_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
      <Input
        aria-label={`Commentaire pour ${row.name}`}
        placeholder="Commentaire"
        value={draft.comment}
        onChange={(e) => onChange({ ...draft, comment: e.target.value })}
      />
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </li>
  );
}
