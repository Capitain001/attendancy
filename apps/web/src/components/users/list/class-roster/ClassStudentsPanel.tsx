// src/components/users/list/class-roster/ClassStudentsPanel.tsx
"use client";

import { useState } from "react";
import { Search } from "lucide-react";

import {
  StudentDetail,
  type StudentEnrollment,
} from "@/components/teacher/students/StudentDetail";
import { ResponsiveDrawer } from "@/components/ui/custom/ResponsiveDrawer";
import { Input } from "@/components/ui/input";
import { useClassEnrollments } from "@/hooks/data/student-enrollments";
import { getInitials } from "@/lib/utils";
import { LoadError, Message } from "./PanelStates";

function studentName(user: StudentEnrollment["student"]["user"]) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return name || "Étudiant sans nom";
}

function matchesQuery(enrollment: StudentEnrollment, query: string) {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  const { firstName, lastName, email, phone } = enrollment.student.user;
  return [
    firstName,
    lastName,
    email,
    phone,
    ...enrollment.studentGroups.map((sg) => sg.group.name),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(q);
}

export function ClassStudentsPanel({ classId }: { classId: string }) {
  const [query, setQuery] = useState("");
  const [selectedEnrollment, setSelectedEnrollment] =
    useState<StudentEnrollment | null>(null);
  const {
    enrollments,
    isLoading: isLoadingEnrollments,
    error: enrollmentsError,
    refetch: refetchEnrollments,
  } = useClassEnrollments(classId);

  const students = enrollments.filter((e) => matchesQuery(e, query));

  return (
    <div className="flex flex-col gap-4 px-7 pt-2 pb-24">
      {isLoadingEnrollments ? (
        <Message>Chargement…</Message>
      ) : enrollmentsError ? (
        <LoadError
          message="Impossible de charger les étudiants."
          onRetry={() => void refetchEnrollments()}
        />
      ) : enrollments.length === 0 ? (
        <Message>Aucun étudiant inscrit.</Message>
      ) : (
        <>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground/40"
            />
            <Input
              type="search"
              aria-label="Rechercher un étudiant"
              placeholder="Rechercher un étudiant…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 rounded-xs pl-9"
            />
          </div>

          {students.length === 0 ? (
            <Message>Aucun étudiant trouvé.</Message>
          ) : (
            <ul className="divide-y divide-foreground/[0.06]">
              {students.map((enrollment) => {
                const user = enrollment.student.user;
                const groupLabel = enrollment.studentGroups
                  .map((sg) => sg.group.name)
                  .join(", ");

                return (
                  <li key={enrollment.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedEnrollment(enrollment)}
                      className="flex h-12 w-full cursor-pointer items-center gap-3 px-1 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-[10px] font-medium text-foreground/60"
                      >
                        {getInitials(user.firstName, user.lastName)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-foreground/80">
                        {studentName(user)}
                      </span>
                      {groupLabel && (
                        <span className="max-w-[40%] shrink-0 truncate text-xs text-foreground/40">
                          {groupLabel}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <ResponsiveDrawer
        open={selectedEnrollment !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedEnrollment(null);
        }}
        title={
          selectedEnrollment
            ? studentName(selectedEnrollment.student.user)
            : "Étudiant"
        }
        description="Détail de l'étudiant"
      >
        {selectedEnrollment && (
          <StudentDetail
            key={selectedEnrollment.id}
            classId={classId}
            enrollment={selectedEnrollment}
          />
        )}
      </ResponsiveDrawer>
    </div>
  );
}
