// src/components/personal/teacher/class/enrollment/EmailEntryRow.tsx
"use client";

import { Check, X } from "lucide-react";

import type { EmailEntry } from "@/hooks/data/student-enrollments/useEmailEntries";
import { cn } from "@/lib/utils";

const NEUTRAL = "bg-muted text-muted-foreground";

const TONES: Record<EmailEntry["status"], string> = {
  checking: NEUTRAL,
  valid: NEUTRAL,
  unverified: NEUTRAL,
  invalid: "bg-destructive text-destructive-foreground",
  suggestion: "bg-warning text-warning-foreground",
};

const MESSAGES: Partial<Record<EmailEntry["status"], string>> = {
  checking: "Vérification…",
  invalid: "Adresse introuvable",
  unverified: "Non vérifiée",
};

interface Props {
  entry: EmailEntry;
  onEdit: () => void;
  onAccept: (suggestion: string) => void;
  onRemove: () => void;
}

export function EmailEntryRow({ entry, onEdit, onAccept, onRemove }: Props) {
  const { email, status, suggestion, reason } = entry;
  // Un domaine jetable refusé existe bel et bien : message distinct.
  const message = reason === "disposable" ? "Adresse jetable" : MESSAGES[status];

  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span
        aria-hidden="true"
        className={cn(
          "relative flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium",
          TONES[status],
        )}
      >
        {status === "checking" ? (
          <span className="absolute inset-1.5 animate-spin">
            <span className="mx-auto block size-1.5 rounded-full bg-current" />
          </span>
        ) : status === "unverified" ? (
          "?"
        ) : (
          email.charAt(0).toUpperCase()
        )}
      </span>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onEdit}
          title="Corriger"
          className="block max-w-full truncate text-left text-sm font-medium"
        >
          {email}
        </button>
        {message && (
          <p role="status" className="text-xs text-muted-foreground">
            {message}
          </p>
        )}
        {suggestion && (
          <button
            type="button"
            onClick={() => onAccept(suggestion)}
            className="flex max-w-full items-center gap-1.5 py-1 text-xs"
          >
            <span className="truncate">{suggestion} ?</span>
            <Check aria-hidden="true" className="size-3.5 shrink-0" />
          </button>
        )}
      </div>

      <button
        type="button"
        aria-label={`Retirer ${email}`}
        onClick={onRemove}
        className="shrink-0 p-2 text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </li>
  );
}
