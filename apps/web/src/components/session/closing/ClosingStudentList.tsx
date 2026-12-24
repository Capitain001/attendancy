// src/components/session/closing/ClosingStudentList.tsx
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getStudentDisplay } from "./helpers/getStudentDisplay";
import type { ClosingStudent } from "./types";

interface ClosingStudentListProps {
  students: ClosingStudent[];
  onSelect: (studentId: string) => void;
  presentIds?: ReadonlySet<string>;
}

/** Absents ou excusés : avatar et nom ; le motif pour les excusés. */
export function ClosingStudentList({ students, onSelect, presentIds }: ClosingStudentListProps) {
  return (
    <ul>
      {students.map((student) => {
        const { name, initials } = getStudentDisplay(student);
        return (
          <li key={student.studentId} className="border-b border-border/60">
            <button
              type="button"
              onClick={() => onSelect(student.studentId)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-muted/60"
            >
              <Avatar className="size-8">
                <AvatarImage src={student.avatarUrl ?? undefined} alt="" className="object-cover" />
                <AvatarFallback className="text-[11px] text-muted-foreground">{initials}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{name}</span>
                {student.status === "EXCUSED" && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {student.permissionReason || "Motif non précisé"}
                  </span>
                )}
              </span>
              {presentIds?.has(student.studentId) && (
                <span className="shrink-0 text-xs text-muted-foreground">Présent</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
