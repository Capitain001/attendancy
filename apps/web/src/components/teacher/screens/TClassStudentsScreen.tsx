// src/components/users/list/TClassStudentsScreen.tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ResponsiveDrawer } from "@/components/ui/custom/ResponsiveDrawer";
import { StudentAvatar } from "@/components/personal/teacher/student/StudentAvatar";
import { getStudentName } from "@/components/personal/teacher/utils";
import Link from "next/link";

import { StudentDetail } from "../students/StudentDetail";
import { type StudentEnrollment } from "../students/StudentDetail";
import { StudentFilter } from "../students/StudentFilter";

interface TClassStudentsScreenProps {
  enrollments: StudentEnrollment[];
  invitationHref: string;
  classId: string;
  loadError?: boolean;
}

export function TClassStudentsScreen({
  enrollments,
  invitationHref,
  classId,
  loadError = false,
}: TClassStudentsScreenProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return enrollments;
    return enrollments.filter(({ student }) => {
      const u = student.user;
      const fullName = `${u.firstName ?? ""} ${u.lastName ?? ""}`.toLowerCase();
      return fullName.includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [enrollments, query]);

  const selected = enrollments.find((e) => e.id === selectedId) ?? null;

  if (loadError) {
    return (
      <div
        role="alert"
        className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center gap-3 px-6 py-8 text-center"
      >
        <h1 className="text-base font-semibold">
          Impossible de charger les étudiants
        </h1>
        <p className="text-sm text-muted-foreground">
          Une erreur est survenue pendant le chargement. Réessayez.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.refresh()}
        >
          Réessayer
        </Button>
      </div>
    );
  }

  if (enrollments.length === 0) {
    return (
      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center gap-3 px-6 py-8 text-center">
        <Users aria-hidden="true" className="size-8 text-muted-foreground" />
        <div className="space-y-1">
          <h1 className="text-base font-semibold">Aucun étudiant inscrit</h1>
          <p className="text-sm text-muted-foreground">
            Invitez des étudiants à rejoindre cette classe.
          </p>
        </div>
        <Button asChild>
          <Link href={invitationHref}>Inviter des étudiants</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-full w-full max-w-2xl bg-background text-foreground">
      <div className="sticky top-0 z-10 border-b border-border/50 bg-background/90 px-3 py-2 backdrop-blur-md">
        <StudentFilter
          query={query}
          setQuery={setQuery}
          total={enrollments.length}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-muted-foreground">
          Aucun résultat pour «&nbsp;{query}&nbsp;»
        </p>
      ) : (
        <ul className="divide-y divide-border/40">
          {filtered.map((enrollment) => {
            const { id, student } = enrollment;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(id);
                    setOpen(true);
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-muted/60"
                >
                  <StudentAvatar
                    user={student.user}
                    className="size-10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium leading-tight">
                      {getStudentName(student.user)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {student.user.email}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ResponsiveDrawer
        open={open}
        onOpenChange={setOpen}
        title={selected ? getStudentName(selected.student.user) : "Étudiant"}
        description="Détail de l'étudiant"
      >
        {selected && (
          <StudentDetail
            key={selected.id}
            enrollment={selected}
            classId={classId}
          />
        )}
      </ResponsiveDrawer>
    </div>
  );
}
