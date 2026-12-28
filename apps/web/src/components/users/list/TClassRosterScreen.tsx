// src/components/users/list/TClassRosterScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, UserPlus } from "lucide-react";
import { HorizontalNavigator } from "@ui/components/navigation/horizontal-navigator";

import { ClassEnrollModal } from "@/components/personal/teacher/class/enrollment/ClassEnrollModal";
import { Button } from "@/components/ui/button";
import { ClassInvitationsPanel } from "./class-roster/ClassInvitationsPanel";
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

      <HorizontalNavigator
        labels={["Étudiants", "Historique des invitations"]}
        panels={[
          <ClassStudentsPanel key="students" classId={classId} />,
          <ClassInvitationsPanel
            key="invitations"
            classId={classId}
            classLabel={classLabel}
          />,
        ]}
      />

      <Button
        type="button"
        className="absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 h-11 rounded-xs px-5 shadow-md"
        onClick={() => setIsEnrollModalOpen(true)}
      >
        <UserPlus aria-hidden="true" className="size-4" />
        Inviter
      </Button>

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
