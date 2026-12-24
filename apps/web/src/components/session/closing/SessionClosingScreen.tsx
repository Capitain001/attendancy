// src/components/session/closing/SessionClosingScreen.tsx
"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAttendanceList } from "@/hooks/data/attendances/use-attendance-list";
import { useStartSession } from "@/hooks/data/sessions/use-start-session";
import {
  buildExcludedListKey,
  clearExcludedIds,
  getExcludedIds,
  subscribeExcludedIds,
  toggleExcludedId,
} from "@/lib/attendance/excluded-store";
import { getScheduleClosingRosterAction } from "@/services/attendance";
import { useUserStore } from "@/store/userStore";
import { toAttendanceRows } from "../attendance-list/helpers/buildAttendanceRows";
import { SessionClosingView } from "./SessionClosingView";

const NO_IDS: ReadonlySet<string> = new Set();

interface SessionClosingScreenProps {
  scheduleId: string;
  teacherId: string;
  // Préfixe de la route du récapitulatif, propre à chaque app.
  reportBasePath: string;
}

/** Branche l'écran de clôture sur les données et la mutation ; l'affichage est dans SessionClosingView. */
export function SessionClosingScreen({ scheduleId, teacherId, reportBasePath }: SessionClosingScreenProps) {
  const router = useRouter();
  const userId = useUserStore((state) => state.user?.id);
  const listKey = buildExcludedListKey(userId, scheduleId);
  const excludedIds = useSyncExternalStore(
    subscribeExcludedIds,
    () => getExcludedIds(listKey),
    () => NO_IDS,
  );

  const { attendances, isLoading } = useAttendanceList({ scheduleId });
  const rows = useMemo(() => toAttendanceRows(attendances), [attendances]);

  const roster = useQuery({
    queryKey: ["attendance-closing-roster", scheduleId],
    queryFn: () => getScheduleClosingRosterAction({ scheduleId }),
    staleTime: 0,
  });

  const { endSession, isEnding } = useStartSession({
    scheduleId,
    teacherId,
    // `replace` : le retour arrière ne doit pas ramener sur une clôture déjà faite.
    onEnded: (_durationMinutes, sessionId) => router.replace(`${reportBasePath}/${sessionId}`),
  });

  const refreshStudents = async () => {
    const fresh = await roster.refetch();
    if (fresh.data?.data) return fresh.data.data.students;
    toast.error(fresh.data?.error ?? "Impossible de charger les étudiants.");
    return null;
  };

  return (
    <SessionClosingView
      key={scheduleId}
      schedule={roster.data?.data?.schedule}
      rows={rows}
      students={roster.data?.data?.students}
      excludedIds={excludedIds}
      onToggleExcluded={(attendanceId) => toggleExcludedId(listKey, attendanceId)}
      onResetExcluded={() => clearExcludedIds(listKey)}
      refreshStudents={refreshStudents}
      onSubmit={(choices) =>
        endSession({ scheduleId, excludedIds: [...excludedIds], ...choices }, () => clearExcludedIds(listKey))
      }
      isLoading={isLoading}
      isSubmitting={isEnding}
    />
  );
}
