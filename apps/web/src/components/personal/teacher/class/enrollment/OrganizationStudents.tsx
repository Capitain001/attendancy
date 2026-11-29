// src/components/personal/teacher/class/enrollment/OrganizationStudents.tsx
"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { getStudentName } from "@/components/personal/teacher/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { StudentAvatar } from "../../student/StudentAvatar";

type OrganizationStudent = {
  id: string;
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    avatar_url: string | null;
  };
};

interface OrganizationStudentsProps {
  students: readonly OrganizationStudent[];
  isSelected: (id: string) => boolean;
  isPending: (email: string) => boolean;
  allSelected: boolean;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  defaultOpen?: boolean;
  className?: string;
}

export function OrganizationStudents({
  students,
  isSelected,
  isPending,
  allSelected,
  onToggle,
  onToggleAll,
  defaultOpen = true,
  className,
}: OrganizationStudentsProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  return (
    <section className={cn("mt-2 border-t border-dashed border-border/40", className)}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="group flex w-full flex-col items-center gap-1.5 rounded-md pt-2 pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {/* poignée de tiroir */}
          <span
            aria-hidden="true"
            className="h-1 w-8 rounded-full bg-muted-foreground/30 transition-colors group-hover:bg-muted-foreground/50"
          />
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
            Autres étudiants
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-4 transition-transform duration-300",
                open && "rotate-180",
              )}
            />
          </span>
        </button>
      </h2>

      {/* La hauteur se réduit en même temps que le contenu descend : effet tiroir */}
      <div
        id={panelId}
        className={cn(
          "grid transition-[grid-template-rows,visibility] duration-300 ease-out",
          open ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn(
              "space-y-1 transition-[transform,opacity] duration-300 ease-out",
              open ? "translate-y-0 opacity-100" : "translate-y-full opacity-0",
            )}
          >
            <label className="flex items-center justify-end gap-2 px-1 py-2">
              <span className="text-xs text-muted-foreground">Tout sélectionner</span>
              <Checkbox
                className="size-5"
                checked={allSelected}
                onCheckedChange={onToggleAll}
              />
            </label>

            <ul>
              {students.map((s) => {
                const pending = isPending(s.user.email);
                return (
                  <li key={s.id}>
                    <label
                      className={cn(
                        "flex items-center gap-3 rounded-md px-1 py-2.5",
                        pending && "opacity-50",
                      )}
                    >
                      <StudentAvatar user={s.user} className="size-8" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {getStudentName(s.user)}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {pending ? "Invité" : s.user.email}
                        </span>
                      </span>
                      <Checkbox
                        checked={isSelected(s.id)}
                        disabled={pending}
                        onCheckedChange={() => onToggle(s.id)}
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}