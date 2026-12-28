// src/components/users/list/TClassRosterScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, Search, UserPlus } from "lucide-react";

import { isInvitationPending } from "@/components/personal/teacher/utils";
import { ClassEnrollModal } from "@/components/personal/teacher/class/enrollment/ClassEnrollModal";
import {
  StudentDetail,
  type StudentEnrollment,
} from "@/components/teacher/students/StudentDetail";
import { Button } from "@/components/ui/button";
import { ResponsiveDrawer } from "@/components/ui/custom/ResponsiveDrawer";
import { Input } from "@/components/ui/input";
import { useClassInvitations } from "@/hooks/data/invitation/use-class-invitations";
import { useClassEnrollments } from "@/hooks/data/student-enrollments";
import { getInitials } from "@/lib/utils";
import { InvitationDrawer } from "./InvitationDrawer";
import { InvitationList } from "./InvitationList";

interface TClassRosterScreenProps {
  classId: string;
  classLabel: string;
  backHref: string;
}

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

export function TClassRosterScreen({
  classId,
  classLabel,
  backHref,
}: TClassRosterScreenProps) {
  const [view, setView] = useState<"students" | "invitations">("students");
  const [query, setQuery] = useState("");
  const [selectedEnrollment, setSelectedEnrollment] =
    useState<StudentEnrollment | null>(null);
  const [selectedInvitationId, setSelectedInvitationId] = useState<
    string | null
  >(null);
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const now = new Date();

  const {
    enrollments,
    isLoading: isLoadingEnrollments,
    error: enrollmentsError,
    refetch: refetchEnrollments,
  } = useClassEnrollments(classId);
  const {
    invitations,
    isLoading: isLoadingInvitations,
    isError: isInvitationsError,
    refetch: refetchInvitations,
    resend,
    revoke,
  } = useClassInvitations(classId, { statuses: ["PENDING"] });

  const students = enrollments.filter((e) => matchesQuery(e, query));
  const pendingInvitations = invitations.filter((i) =>
    isInvitationPending(i, now),
  );
  const selectedInvitation =
    pendingInvitations.find((i) => i.id === selectedInvitationId) ?? null;

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-8 sm:px-6">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={backHref}
            aria-label="Retour à la classe"
            className="inline-flex min-h-9 shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Link>

          <h1 className="min-w-0 truncate text-xl font-semibold text-foreground">
            {classLabel}
          </h1>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() =>
              setView(view === "students" ? "invitations" : "students")
            }
            className="cursor-pointer text-sm font-medium text-muted-foreground underline underline-offset-8 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {view === "students" ? "Invitations" : "Étudiants"}
          </button>
        </div>
      </header>

      {view === "students" ? (
        <section aria-label="Étudiants" className="flex flex-col gap-4">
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
        </section>
      ) : (
        <section aria-label="Invitations" className="flex flex-col gap-4">
          <Button
            type="button"
            className="h-11 w-full rounded-xs"
            onClick={() => setIsEnrollModalOpen(true)}
          >
            <UserPlus aria-hidden="true" className="size-4" />
            Inviter
          </Button>

          {isLoadingInvitations ? (
            <Message>Chargement…</Message>
          ) : isInvitationsError ? (
            <LoadError
              message="Impossible de charger les invitations."
              onRetry={() => void refetchInvitations()}
            />
          ) : pendingInvitations.length === 0 ? (
            <Message>Aucune invitation en attente.</Message>
          ) : (
            <InvitationList
              invitations={pendingInvitations}
              now={now}
              onInvitationClick={(i) => setSelectedInvitationId(i.id)}
            />
          )}
        </section>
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
            enrollment={selectedEnrollment}
            onClose={() => setSelectedEnrollment(null)}
          />
        )}
      </ResponsiveDrawer>

      <InvitationDrawer
        invitation={selectedInvitation}
        classLabel={classLabel}
        now={now}
        resendPending={resend.isPending}
        revokePending={revoke.isPending}
        onResend={(invitation) => resend.mutate(invitation)}
        onRevoke={(invitation, close) =>
          revoke.mutate(invitation, { onSuccess: close })
        }
        onClose={() => setSelectedInvitationId(null)}
      />

      {isEnrollModalOpen && (
        <ClassEnrollModal
          classId={classId}
          classLabel={classLabel}
          onClose={() => setIsEnrollModalOpen(false)}
        />
      )}
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <p className="py-12 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-12">
      <p className="text-sm text-destructive">{message}</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Réessayer
      </Button>
    </div>
  );
}
