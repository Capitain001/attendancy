// src/components/session/AttendanceList.tsx
"use client";

import { useMemo } from "react";
import { useAttendanceList } from "@/hooks/data/attendances/use-attendance-list";
import { cn } from "@/lib/utils";
import { AttendanceEmptyState } from "./attendance-list/AttendanceEmptyState";
import { AttendanceSkeleton } from "./attendance-list/AttendanceSkeleton";
import { AttendanceTable } from "./attendance-list/AttendanceTable";
import { toAttendanceRows } from "./attendance-list/helpers/buildAttendanceRows";

interface AttendanceListProps {
  scheduleId: string;
  className?: string;
}

/** Branche les données de présence d'une séance sur la vue AttendanceTable. */
export function AttendanceList({ scheduleId, className }: AttendanceListProps) {
  const { attendances, isLoading, isPending, confirmMany } = useAttendanceList({ scheduleId });
  const rows = useMemo(() => toAttendanceRows(attendances), [attendances]);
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
      // Nouvelle séance : filtre et sélection repartent de zéro.
      key={scheduleId}
      rows={rows}
      onConfirm={confirmMany}
      isConfirming={isPending.many}
      className={containerClassName}
    />
  );
}
