"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useClassRequests } from "@/hooks/data/class-access/use-class-requests";
import { ClassRequestRow } from "./ClassRequestRow";
import { LoadError, Message } from "./PanelStates";
import { RejectedRequestsSheet } from "./RejectedRequestsSheet";

export function ClassRequestsPanel({ classId }: { classId: string }) {
  const { data, pending, rejected, isLoading, isFetching, refetch, decide } =
    useClassRequests(classId);
  const [showRejected, setShowRejected] = useState(false);

  if (isLoading) return <Message>Chargement…</Message>;
  // Une relecture ratée ne doit pas effacer une liste déjà affichée.
  if (!data) {
    return <LoadError message="Impossible de charger les demandes." onRetry={() => void refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4 px-7 pt-2 pb-24">
      <div className="flex justify-end gap-2">
        {rejected.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowRejected(true)}>
            Refusées ({rejected.length})
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" disabled={isFetching} onClick={() => void refetch()}>
          Actualiser
        </Button>
      </div>

      {pending.length === 0 ? (
        <Message>Aucune demande en attente.</Message>
      ) : (
        <ul className="divide-y divide-border/40">
          {pending.map((request) => (
            <ClassRequestRow key={request.id} request={request}>
              <Button type="button" size="sm" variant="ghost" className="rounded-xs" disabled={decide.isPending}
                onClick={() => decide.mutate({ classRequestId: request.id, status: "REJECTED" })}>
                Refuser
              </Button>
              <Button type="button" size="sm" className="rounded-xs" disabled={decide.isPending}
                onClick={() => decide.mutate({ classRequestId: request.id, status: "ACCEPTED" })}>
                Accepter
              </Button>
            </ClassRequestRow>
          ))}
        </ul>
      )}

      <RejectedRequestsSheet
        open={showRejected}
        onOpenChange={setShowRejected}
        requests={rejected}
        disabled={decide.isPending}
        onAccept={(classRequestId) => decide.mutate({ classRequestId, status: "ACCEPTED" })}
      />
    </div>
  );
}
