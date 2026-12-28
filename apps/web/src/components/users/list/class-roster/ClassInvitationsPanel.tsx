// src/components/users/list/class-roster/ClassInvitationsPanel.tsx
"use client";

import { useState } from "react";

import { useClassInvitations } from "@/hooks/data/invitation/use-class-invitations";
import { InvitationDrawer } from "../InvitationDrawer";
import { InvitationList } from "../InvitationList";
import { LoadError, Message } from "./PanelStates";

interface ClassInvitationsPanelProps {
  classId: string;
  classLabel: string;
}

export function ClassInvitationsPanel({
  classId,
  classLabel,
}: ClassInvitationsPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = new Date();
  // Sans filtre de statut : tout l'historique, hors invitations révoquées.
  const { invitations, isLoading, isError, refetch, resend, revoke } =
    useClassInvitations(classId);

  const selected = invitations.find((i) => i.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-4 px-7 pt-2 pb-24">
      <h2 className="text-sm font-semibold text-foreground/70">
        Historique des invitations
      </h2>

      {isLoading ? (
        <Message>Chargement…</Message>
      ) : isError ? (
        <LoadError
          message="Impossible de charger les invitations."
          onRetry={() => void refetch()}
        />
      ) : invitations.length === 0 ? (
        <Message>Aucune invitation.</Message>
      ) : (
        <InvitationList
          invitations={invitations}
          now={now}
          onInvitationClick={(i) => setSelectedId(i.id)}
        />
      )}

      <InvitationDrawer
        invitation={selected}
        classLabel={classLabel}
        now={now}
        resendPending={resend.isPending}
        revokePending={revoke.isPending}
        onResend={(invitation) => resend.mutate(invitation)}
        onRevoke={(invitation, close) =>
          revoke.mutate(invitation, { onSuccess: close })
        }
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
