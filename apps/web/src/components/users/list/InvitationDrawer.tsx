
// src/components/users/list/InvitationDrawer.tsx
"use client";

import { useState } from "react";
import { ChevronLeft, Loader2, RotateCw, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import type { InvitationListItem } from "@/modules/invitation";
import { getStatusBadgeInfo } from "@/modules/invitation/status";
import { resolveInvitationUiStatus } from "@/modules/invitation/policy";

const invitationDateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

interface InvitationDrawerProps {
  invitation: InvitationListItem | null;
  classLabel: string;
  now: Date;
  resendPending: boolean;
  revokePending: boolean;
  onResend: (invitation: InvitationListItem) => void;
  onRevoke: (
    invitation: InvitationListItem,
    closeInvitation: () => void,
  ) => void;
  onClose: () => void;
}

export function InvitationDrawer({
  invitation,
  classLabel,
  now,
  resendPending,
  revokePending,
  onResend,
  onRevoke,
  onClose,
}: InvitationDrawerProps) {
  const [isConfirmingRevoke, setIsConfirmingRevoke] = useState(false);
  const isPending = resendPending || revokePending;
  const status = invitation
    ? resolveInvitationUiStatus(invitation, now)
    : null;
  const badge = status ? getStatusBadgeInfo(status) : null;
  const canManageInvitation = status === "PENDING" || status === "EXPIRED";

  const close = () => {
    setIsConfirmingRevoke(false);
    onClose();
  };

  return (
    <Sheet
      open={invitation !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) close();
      }}
    >
      {/* [&>button]:hidden masque la croix intégrée : le retour est à gauche, le titre à droite. */}
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md [&>button]:hidden"
      >
        {invitation && badge && (
          <>
            <header className="flex items-center justify-between gap-4 px-6 pt-4">
              <SheetClose
                aria-label="Retour"
                className="inline-flex min-h-9 shrink-0 cursor-pointer items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </SheetClose>
              <SheetTitle className="text-xl font-semibold text-foreground">
                Invitation en attente
              </SheetTitle>
              <SheetDescription className="sr-only">
                Détails de l’invitation pour {classLabel}
              </SheetDescription>
            </header>

            <dl className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-6 pt-10 text-sm">
              {invitation.details?.name && (
                <Row label="Nom">{invitation.details.name}</Row>
              )}
              <Row label="E-mail">{invitation.email}</Row>
              {invitation.details?.enrollment?.parentEmail && (
                <Row label="E-mail du parent">
                  {invitation.details.enrollment.parentEmail}
                </Row>
              )}
              <Row label="Classe">{classLabel}</Row>
              <Row label="Statut">{badge.label}</Row>
              <Row label="Envoyée le">
                <DateValue date={invitation.createdAt} />
              </Row>
              <Row label="Expire le">
                {invitation.expiresAt ? (
                  <DateValue date={invitation.expiresAt} />
                ) : (
                  "Aucune échéance"
                )}
              </Row>
              {invitation.usedAt && (
                <Row label="Réponse le">
                  <DateValue date={invitation.usedAt} />
                </Row>
              )}
            </dl>

            {canManageInvitation && (
              <div className="flex shrink-0 flex-col gap-3 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                {isConfirmingRevoke ? (
                  <>
                    <p className="text-center text-sm text-muted-foreground">
                      Le lien de cette invitation ne sera plus utilisable.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11 flex-1 rounded-xs"
                        onClick={() => setIsConfirmingRevoke(false)}
                        disabled={isPending}
                      >
                        Annuler
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        className="h-11 flex-1 rounded-xs"
                        onClick={() => onRevoke(invitation, close)}
                        disabled={isPending}
                      >
                        {revokePending && (
                          <Loader2 className="size-4 animate-spin" />
                        )}
                        Confirmer
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      className="h-11 flex-1 rounded-xs"
                      onClick={() => onResend(invitation)}
                      disabled={isPending}
                    >
                      {resendPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <RotateCw className="size-4" />
                      )}
                      Relancer
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-11 flex-1 rounded-xs text-destructive hover:text-destructive"
                      onClick={() => setIsConfirmingRevoke(true)}
                      disabled={isPending}
                    >
                      <XCircle className="size-4" />
                      Révoquer
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words text-foreground [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  );
}

function DateValue({ date }: { date: Date }) {
  return (
    <time dateTime={date.toISOString()}>
      {invitationDateTimeFormat.format(date)}
    </time>
  );
}
