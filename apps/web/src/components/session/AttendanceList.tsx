// src/components/session/AttendanceList.tsx
"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useAttendanceList } from "@/hooks/data/attendances/use-attendance-list";
import {
  buildExcludedListKey,
  clearExcludedIds,
  getExcludedIds,
  subscribeExcludedIds,
  toggleExcludedId,
} from "@/lib/attendance/excluded-store";
import { cn } from "@/lib/utils";
import { useUserStore } from "@/store/userStore";
import { AttendanceEmptyState } from "./attendance-list/AttendanceEmptyState";
import { AttendanceSkeleton } from "./attendance-list/AttendanceSkeleton";
import { AttendanceTable } from "./attendance-list/AttendanceTable";
import { toAttendanceRows } from "./attendance-list/helpers/buildAttendanceRows";

const NO_IDS: ReadonlySet<string> = new Set();

interface AttendanceListProps {
  scheduleId: string;
  className?: string;
}

/** Branche les données de présence d'une séance sur la vue AttendanceTable. */
export function AttendanceList({ scheduleId, className }: AttendanceListProps) {
  const { attendances, isLoading } = useAttendanceList({ scheduleId });
  const rows = useMemo(() => toAttendanceRows(attendances), [attendances]);
  const userId = useUserStore((state) => state.user?.id);
  const listKey = buildExcludedListKey(userId, scheduleId);
  const excludedIds = useSyncExternalStore(
    subscribeExcludedIds,
    () => getExcludedIds(listKey),
    () => NO_IDS,
  );
  const containerClassName = cn("rounded-lg border border-border", className);

  if (isLoading) return <AttendanceSkeleton />;

  if (rows.length === 0) {
    return (
      <div className={cn("flex flex-col", containerClassName)}>
        <AttendanceEmptyState />
      </div>
    );
  }

  return (
    <AttendanceTable
      // Nouvelle séance : le tri repart de zéro.
      key={scheduleId}
      rows={rows}
      excludedIds={excludedIds}
      onToggle={(id) => toggleExcludedId(listKey, id)}
      onResetExcluded={() => clearExcludedIds(listKey)}
      className={containerClassName}
    />
  );
}
