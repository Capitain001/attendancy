// src/components/personal/teacher/class/enrollment/ClassEnrollModal.tsx
"use client"; // imposé par useClassEnrollForm (hook), le rendu lui-même est du pur HTML/CSS

import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useClassEnrollForm } from "@/hooks/data/student-enrollments/useClassEnrollForm";
import { cn } from "@/lib/utils";

import { input } from "@attendancy/ui/styles";
import { RippleButton } from "@/components/ui/ripple-button";
import { OrganizationStudents } from "./OrganizationStudents";

interface Props {
  classId: string;
  classLabel: string;
  groups?: readonly { id: string; name: string }[];
  onClose: () => void;
}

export function ClassEnrollModal({ classId, classLabel, groups = [], onClose }: Props) {
  const f = useClassEnrollForm({ classId, onClose });

  // Un seul champ : alimente la recherche ET l'ajout d'emails.
  const onChange = (value: string) => {
    f.setEmailInput(value);
    f.setQuery(value);
  };
  const add = () => {
    f.addEmails(f.emailInput);
    f.setQuery("");
  };
  const looksLikeEmail = f.emailInput.includes("@");
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.emailInput.trim());

  return (
    <Dialog open onOpenChange={(open) => !open && !f.isSending && onClose()}>
      <DialogContent className="top-0 left-0 flex h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 sm:max-w-none">
        <DialogTitle className="px-12 pt-12 text-center text-base leading-snug">
          Inviter dans {classLabel}
        </DialogTitle>

        <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4 md:px-6">
          <Input
            aria-label="Rechercher un étudiant ou saisir une adresse e-mail"
            type="text"
            inputMode="email"
            enterKeyHint="done"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            placeholder="Nom ou email…"
            value={f.emailInput}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (looksLikeEmail) add();
              }
            }}
            className={cn(
              "h-12 bg-muted/30 transition-colors",
              input.underline,
              isValidEmail && "text-primary",
            )}
          />

          {f.emailIssues.length > 0 && (
            <ul className="space-y-0.5 text-xs text-destructive">
              {f.emailIssues.map((issue) => <li key={issue}>{issue}</li>)}
            </ul>
          )}

          {f.failures.length > 0 && (
            <ul className="space-y-0.5 text-xs text-destructive">
              {f.failures.map(({ email, error }) => (
                <li key={email}>{email} : {error}</li>
              ))}
            </ul>
          )}

          {f.newEmails.length > 0 && (
            <ul className="space-y-2">
              {f.newEmails.map((email) => (
                <li
                  key={email}
                  className="flex items-center gap-2 rounded-md border border-dashed py-1 pr-1 pl-3 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">{email}</span>
                  <button
                    type="button"
                    aria-label={`Retirer ${email}`}
                    className="shrink-0 rounded-full p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    onClick={() => f.removeEmail(email)}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {groups.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => (
                <Button
                  key={g.id}
                  type="button"
                  size="sm"
                  variant={f.groupSelection.has(g.id) ? "default" : "outline"}
                  className="h-8 rounded-full px-3 text-xs"
                  onClick={() => f.groupSelection.toggle(g.id)}
                >
                  {g.name}
                </Button>
              ))}
            </div>
          )}

          {f.isLoading ? (
            <ul aria-busy="true" aria-label="Chargement des étudiants">
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 px-1 py-2.5">
                  <Skeleton className="size-8 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-32" />
                    <Skeleton className="h-3 w-44" />
                  </div>
                  <Skeleton className="size-4 rounded-[4px]" />
                </li>
              ))}
            </ul>
          ) : f.students.length > 0 ? (
            <OrganizationStudents
              students={f.students}
              isSelected={f.isSelected}
              isPending={f.isPending}
              allSelected={f.allSelected}
              onToggle={f.toggle}
              onToggleAll={f.toggleAll}
            />
          ) : looksLikeEmail ? (
            isValidEmail && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Appuyez sur Entrée pour ajouter cette adresse
              </p>
            )
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">Aucun résultat</p>
          )}
        </div>

        <DialogFooter className="p-4 pt-1">
          <RippleButton
            type="button"
            className="h-12 w-full max-w-md self-center rounded-sm text-xl"
            onClick={f.submit}
            disabled={f.isSending || f.totalCount === 0}
          >
            {f.isSending ? "Envoi…" : f.totalCount > 0 ? `Inviter (${f.totalCount})` : "Inviter"}
          </RippleButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}