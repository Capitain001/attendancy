// src/components/users/list/class-roster/ClassInvitationsPanel.tsx
"use client";

import { useState } from "react";
import { Search } from "lucide-react";

import { isInvitationPending } from "@/components/personal/teacher/utils";
import { Input } from "@/components/ui/input";
import { useClassInvitations } from "@/hooks/data/invitation/use-class-invitations";
import { InvitationDrawer } from "../InvitationDrawer";
import { InvitationList } from "../InvitationList";
import { LoadError, Message } from "./PanelStates";

// Au-delà, la liste dépasse la hauteur d'un écran de téléphone.
const SEARCH_THRESHOLD = 8;

interface ClassInvitationsPanelProps {
  classId: string;
  classLabel: string;
}

export function ClassInvitationsPanel({
  classId,
  classLabel,
}: ClassInvitationsPanelProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = new Date();
  const { invitations, isLoading, isError, refetch, resend, revoke } =
    useClassInvitations(classId, { statuses: ["PENDING"] });

  const pending = invitations.filter((i) => isInvitationPending(i, now));
  const showSearch = pending.length >= SEARCH_THRESHOLD;
  // Si le champ disparaît, une saisie restante ne doit plus filtrer la liste.
  const q = showSearch ? query.trim().toLowerCase() : "";
  const visible = q
    ? pending.filter((i) =>
        [i.details?.name, i.email].some((v) => v?.toLowerCase().includes(q)),
      )
    : pending;
  const selected = pending.find((i) => i.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-4 px-7 pt-2 pb-24">
      <h2 className="text-sm font-semibold text-foreground/70">
        Invitations en attente
      </h2>

      {isLoading ? (
        <Message>Chargement…</Message>
      ) : isError ? (
        <LoadError
          message="Impossible de charger les invitations."
          onRetry={() => void refetch()}
        />
      ) : pending.length === 0 ? (
        <p className="pt-24 text-center text-base text-muted-foreground">
          Aucune invitation en attente.
        </p>
      ) : (
        <>
          {showSearch && (
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground/40"
              />
              <Input
                type="search"
                aria-label="Rechercher une invitation"
                placeholder="Rechercher une invitation…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-11 rounded-xs pl-9"
              />
            </div>
          )}

          {visible.length === 0 ? (
            <Message>Aucune invitation trouvée.</Message>
          ) : (
            <InvitationList
              invitations={visible}
              now={now}
              onInvitationClick={(i) => setSelectedId(i.id)}
            />
          )}
        </>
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
