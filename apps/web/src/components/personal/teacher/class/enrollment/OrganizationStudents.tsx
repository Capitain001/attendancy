// src/components/personal/teacher/class/enrollment/OrganizationStudents.tsx
"use client";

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
  className?: string;
}

export function OrganizationStudents({
  students,
  isSelected,
  isPending,
  allSelected,
  onToggle,
  onToggleAll,
  className,
}: OrganizationStudentsProps) {
  return (
    <section className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium text-muted-foreground">
          Étudiants disponibles
        </h2>
        <button
          type="button"
          onClick={onToggleAll}
          className="text-xs font-medium text-primary hover:underline"
        >
          {allSelected ? "Tout désélectionner" : "Tout sélectionner"}
        </button>
      </div>

      <ul className="divide-y rounded-lg border">
        {students.map((s) => {
          const pending = isPending(s.user.email);
          const selected = isSelected(s.id);

          return (
            <li key={s.id}>
              <label
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 transition-colors",
                  pending
                    ? "cursor-not-allowed opacity-55"
                    : "cursor-pointer hover:bg-muted/40",
                  selected && !pending && "bg-primary/5",
                )}
              >
                <StudentAvatar user={s.user} className="size-8 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium leading-tight">
                    {getStudentName(s.user)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.user.email}
                  </p>
                </div>

                {pending ? (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Invité
                  </span>
                ) : (
                  <Checkbox
                    checked={selected}
                    onCheckedChange={() => onToggle(s.id)}
                  />
                )}
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}