// src/components/users/list/TClassInvitationScreen.tsx
"use client";


import { useState } from "react";
import { useParams } from "next/navigation";
import { UserPlus } from "lucide-react";

import { isInvitationPending } from "@/components/personal/teacher/utils";
import { ClassEnrollModal } from "@/components/personal/teacher/class/enrollment/ClassEnrollModal";
import { Button } from "@/components/ui/button";
import { useClassInvitations } from "@/hooks/data/invitation/use-class-invitations";
import { useClassEnrollments } from "@/hooks/data/student-enrollments";
import { ClassInvitationsSection } from "./ClassInvitationsSection";
import { InvitationDrawer } from "./InvitationDrawer";
import { ParticipantList } from "./ParticipantList";
import { cn } from "@/lib/utils";
import { rippleButtonClasses } from "@/components/ui/ripple-button";

interface TClassInvitationScreenProps {
  classId: string;
  classLabel: string;
  slug?: string;
}

export function TClassInvitationScreen({
  classId,
  classLabel,
  slug,
}: TClassInvitationScreenProps) {
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [selectedInvitationId, setSelectedInvitationId] = useState<
    string | null
  >(null);
  const params = useParams<{ slug?: string }>();
  const activeSlug = slug ?? params?.slug;
  const studentsHref = activeSlug
    ? `/personal/${encodeURIComponent(activeSlug)}/teacher/classes/${classId}/students`
    : undefined;
  const now = new Date();

  const {
    invitations,
    isLoading: isLoadingInvitations,
    isFetching: isFetchingInvitations,
    isError: isInvitationQueryError,
    error: invitationQueryError,
    refetch: refetchInvitations,
    resend,
    revoke,
  } = useClassInvitations(classId, { statuses: ["PENDING"] });
  const {
    enrollments,
    isLoading: isLoadingEnrollments,
    error: enrollmentsError,
    refetch: refetchEnrollments,
  } = useClassEnrollments(classId);

  const participants = enrollments.map((enrollment) => enrollment.student);
  const pendingInvitations = invitations.filter((invitation) =>
    isInvitationPending(invitation, now),
  );
  const selectedInvitation =
    pendingInvitations.find(
      (invitation) => invitation.id === selectedInvitationId,
    ) ?? null;
  const errorMessage =
    invitationQueryError instanceof Error
      ? invitationQueryError.message
      : "Impossible de charger les invitations.";
  const closeInvitation = () => setSelectedInvitationId(null);

  const studentsCount = isLoadingEnrollments
    ? "…"
    : enrollmentsError
      ? "—"
      : participants.length;

  return (
    <div className="space-y-8 px-6 pt-4 pb-28">
      {/* 1 + 2. Classe + Étudiants (bloc compact) */}
      <div className="space-y-3">
        <header>
          <h1 className="text-center text-lg font-semibold">{classLabel}</h1>
        </header>

        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            Étudiants
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              {studentsCount}
            </span>
          </h2>

          {enrollmentsError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <p className="text-sm text-destructive">
                Impossible de charger les inscrits.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void refetchEnrollments()}
              >
                Réessayer
              </Button>
            </div>
          ) : (
            <ParticipantList
              participants={participants}
              isLoading={isLoadingEnrollments}
              moreHref={studentsHref}
            />
          )}
        </section>
      </div>

      {/* 3. Invitations en attente */}
      <ClassInvitationsSection
        invitations={pendingInvitations}
        isLoading={isLoadingInvitations}
        isFetching={isFetchingInvitations}
        isError={isInvitationQueryError}
        errorMessage={errorMessage}
        now={now}
        onRetry={() => void refetchInvitations()}
        onInvitationClick={(invitation) =>
          setSelectedInvitationId(invitation.id)
        }
      />

      {/* Action principale, fixée en bas */}
      {!isEnrollModalOpen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center bg-gradient-to-t from-background via-background/90 to-transparent px-6 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            className={cn(
              rippleButtonClasses,
              "pointer-events-auto flex h-12 w-full max-w-md items-center justify-center gap-2 rounded-xs text-base",
            )}
            onClick={() => setIsEnrollModalOpen(true)}
          >
            <UserPlus className="size-5" />
            Inviter des étudiants
          </button>
        </div>
      )}

      <InvitationDrawer
        invitation={selectedInvitation}
        classLabel={classLabel}
        now={now}
        resendPending={resend.isPending}
        revokePending={revoke.isPending}
        onResend={(invitation) => resend.mutate(invitation)}
        onRevoke={(invitation, closeInvitation) =>
          revoke.mutate(invitation, { onSuccess: closeInvitation })
        }
        onClose={closeInvitation}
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