// apps/web/src/components/personal/teacher/evaluations/StudentGradeRow.tsx
"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";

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
  const [commentOpen, setCommentOpen] = useState(Boolean(draft.comment));
  const error = getGradeError(toGradeEntry(row.enrollmentId, draft), maxScore);
  const hasComment = draft.comment.trim().length > 0;

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center gap-2.5">
        <StudentAvatar user={row.user} className="size-7 shrink-0" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground/90">
          {row.name}
        </p>

        <input
          inputMode="decimal"
          aria-label={`Note de ${row.name}`}
          placeholder={`/ ${maxScore}`}
          value={draft.score}
          // Saisir une note passe le statut à « Noté »
          onChange={(e) =>
            onChange({
              ...draft,
              score: e.target.value,
              status: e.target.value ? "GRADED" : "PENDING",
            })
          }
          className="h-8 w-16 rounded-xs border border-foreground/20 bg-transparent px-2 text-right font-mono text-sm tabular-nums text-foreground placeholder:text-foreground/35 focus:border-foreground focus:outline-none"
        />

        <select
          aria-label={`Statut de ${row.name}`}
          value={draft.status}
          onChange={(e) => {
            const status = e.target.value as GradeDraft["status"];
            onChange({ ...draft, status, score: status === "GRADED" ? draft.score : "" });
          }}
          className="h-8 rounded-xs bg-transparent pr-1 text-xs text-foreground/65 transition-colors hover:text-foreground focus:outline-none"
        >
          {GRADE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {GRADE_STATUS_LABELS[status]}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setCommentOpen((open) => !open)}
          aria-label={`Commentaire pour ${row.name}`}
          aria-expanded={commentOpen}
          className={`inline-flex size-8 shrink-0 items-center justify-center rounded-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            hasComment || commentOpen
              ? "text-foreground"
              : "text-foreground/35 hover:text-foreground/70"
          }`}
        >
          <MessageSquare aria-hidden="true" className="size-3.5" />
        </button>
      </div>

      {commentOpen && (
        <input
          aria-label={`Commentaire pour ${row.name}`}
          placeholder="Ajouter un commentaire…"
          value={draft.comment}
          onChange={(e) => onChange({ ...draft, comment: e.target.value })}
          className="h-8 w-full rounded-xs border-b border-foreground/15 bg-transparent px-1 text-xs text-foreground placeholder:text-foreground/35 focus:border-foreground focus:outline-none"
        />
      )}

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}