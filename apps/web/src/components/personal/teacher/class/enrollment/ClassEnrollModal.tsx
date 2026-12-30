// src/components/personal/teacher/class/enrollment/ClassEnrollModal.tsx
"use client";

import { Plus, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useClassEnrollForm } from "@/hooks/data/student-enrollments/useClassEnrollForm";
import { cn } from "@/lib/utils";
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
        {/* Header */}
        <div className="border-b px-5 py-4">
          <DialogTitle className="text-base font-semibold">
            Inviter dans {classLabel}
          </DialogTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Recherchez un étudiant existant ou saisissez une adresse e-mail.
          </p>
        </div>

        {/* Body scrollable */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Champ de recherche / saisie */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Rechercher un étudiant ou saisir une adresse e-mail"
                type="text"
                inputMode="email"
                enterKeyHint="done"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                placeholder="Nom ou adresse e-mail…"
                value={f.emailInput}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (looksLikeEmail) add();
                  }
                }}
                className={cn(
                  "h-10 pl-9 pr-20 text-sm",
                  isValidEmail && "border-primary/50 focus-visible:ring-primary/30",
                )}
              />
              {isValidEmail && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={add}
                  className="absolute top-1/2 right-1.5 h-7 -translate-y-1/2 gap-1 px-2 text-xs"
                >
                  <Plus className="size-3.5" />
                  Ajouter
                </Button>
              )}
            </div>

            {/* Erreurs */}
            {(f.emailIssues.length > 0 || f.failures.length > 0) && (
              <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <ul className="space-y-0.5">
                  {f.emailIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                  {f.failures.map(({ email, error }) => (
                    <li key={email}>
                      {email} : {error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Chips compacts des emails ajoutés */}
            {f.newEmails.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {f.newEmails.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 rounded-full bg-secondary py-1 pr-1 pl-2.5 text-xs font-medium text-secondary-foreground"
                  >
                    <span className="max-w-[200px] truncate">{email}</span>
                    <button
                      type="button"
                      aria-label={`Retirer ${email}`}
                      onClick={() => f.removeEmail(email)}
                      className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Groupes */}
          {groups.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Assigner à un groupe
              </span>
              <div className="flex flex-wrap gap-1.5">
                {groups.map((g) => {
                  const active = f.groupSelection.has(g.id);
                  return (
                    <Button
                      key={g.id}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      className="h-7 rounded-full px-3 text-xs"
                      onClick={() => f.groupSelection.toggle(g.id)}
                    >
                      {g.name}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Liste des étudiants */}
          {f.isLoading ? (
            <ul aria-busy="true" aria-label="Chargement des étudiants" className="divide-y">
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5">
                  <Skeleton className="size-9 rounded-full" />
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
              <p className="py-8 text-center text-xs text-muted-foreground">
                Cliquez sur <strong>Ajouter</strong> ou appuyez sur Entrée.
              </p>
            )
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Aucun étudiant trouvé.
            </p>
          )}
        </div>

        {/* Footer ancré */}
        <DialogFooter className="border-t bg-muted/20 px-5 py-3">
          <RippleButton
            type="button"
            className="h-10 w-full rounded-md text-sm font-medium"
            onClick={f.submit}
            disabled={f.isSending || f.totalCount === 0}
          >
            {f.isSending
              ? "Envoi en cours…"
              : f.totalCount > 0
                ? `Envoyer ${f.totalCount} invitation${f.totalCount > 1 ? "s" : ""}`
                : "Inviter"}
          </RippleButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}