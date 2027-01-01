// src/components/users/list/TClassRosterScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, QrCode, Settings, UserPlus } from "lucide-react";
import { HorizontalNavigator } from "@ui/components/navigation/horizontal-navigator";

import { ClassEnrollModal } from "@/components/personal/teacher/class/enrollment/ClassEnrollModal";
import { Button } from "@/components/ui/button";
import { useClassAccessSignal } from "@/hooks/data/class-access/use-class-access-signal";
import { useClassRequests } from "@/hooks/data/class-access/use-class-requests";
import { ClassAccessSettingsSheet } from "./class-roster/ClassAccessSettingsSheet";
import { ClassAccessSheet } from "./class-roster/ClassAccessSheet";
import {
  CLASS_ROSTER_REQUESTS_VIEW_INDEX,
  CLASS_ROSTER_VIEW_LABELS,
  resolveRequestsShortcutLabel,
} from "./class-roster/class-roster-views";
import { ClassInvitationsPanel } from "./class-roster/ClassInvitationsPanel";
import { ClassRequestsPanel } from "./class-roster/ClassRequestsPanel";
import { ClassStudentsPanel } from "./class-roster/ClassStudentsPanel";

interface TClassRosterScreenProps {
  classId: string;
  classLabel: string;
  backHref: string;
}

export function TClassRosterScreen({
  classId,
  classLabel,
  backHref,
}: TClassRosterScreenProps) {
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [isAccessSheetOpen, setIsAccessSheetOpen] = useState(false);
  const [isAccessSettingsOpen, setIsAccessSettingsOpen] = useState(false);
  const [viewIndex, setViewIndex] = useState(0);
  useClassAccessSignal(classId);
  const { pending } = useClassRequests(classId);
  const requestsShortcutLabel = resolveRequestsShortcutLabel(pending.length, viewIndex);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-4 px-4 pt-4 pb-2 sm:px-6">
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
      </header>

      <div className="flex min-h-9 items-center justify-between gap-3 px-7">
        <h2 className="min-w-0 truncate text-sm font-semibold text-foreground/70">
          {CLASS_ROSTER_VIEW_LABELS[viewIndex]}
        </h2>
        {viewIndex === CLASS_ROSTER_REQUESTS_VIEW_INDEX ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Paramètres des demandes"
            className="size-8 text-muted-foreground hover:text-foreground"
            onClick={() => setIsAccessSettingsOpen(true)}
          >
            <Settings aria-hidden="true" className="size-4" />
          </Button>
        ) : (
          requestsShortcutLabel && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setViewIndex(CLASS_ROSTER_REQUESTS_VIEW_INDEX)}
            >
              {requestsShortcutLabel}
            </Button>
          )
        )}
      </div>

      <HorizontalNavigator
        labels={CLASS_ROSTER_VIEW_LABELS}
        index={viewIndex}
        onIndexChange={setViewIndex}
        panels={[
          <ClassStudentsPanel key="students" classId={classId} />,
          <ClassRequestsPanel key="requests" classId={classId} />,
          <ClassInvitationsPanel
            key="invitations"
            classId={classId}
            classLabel={classLabel}
          />,
        ]}
      />

      <div className="absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xs px-5 shadow-md"
          onClick={() => setIsAccessSheetOpen(true)}
        >
          <QrCode aria-hidden="true" className="size-4" />
          QR code
        </Button>
        <Button
          type="button"
          className="h-11 rounded-xs px-5 shadow-md"
          onClick={() => setIsEnrollModalOpen(true)}
        >
          <UserPlus aria-hidden="true" className="size-4" />
          Inviter
        </Button>
      </div>

      <ClassAccessSheet classId={classId} open={isAccessSheetOpen} onOpenChange={setIsAccessSheetOpen} />
      <ClassAccessSettingsSheet
        classId={classId}
        open={isAccessSettingsOpen}
        onOpenChange={setIsAccessSettingsOpen}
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
