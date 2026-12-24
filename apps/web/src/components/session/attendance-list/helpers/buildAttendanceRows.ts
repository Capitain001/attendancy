// src/components/session/attendance-list/helpers/buildAttendanceRows.ts
import type { AttendanceStatus } from "@/generated/prisma/browser";
import { getFullName } from "@/lib/utils";
import type { GetScheduleAttendancesDto } from "@attendancy/types";

export type AttendanceSort = "recordedAt" | "name";

export interface AttendanceRow {
  id: string;
  name: string;
  status: AttendanceStatus;
  recordedAt: Date | string;
}

export function toAttendanceRows(attendances: GetScheduleAttendancesDto): AttendanceRow[] {
  // EXCUSED vient d'une permission acceptée, pas d'un scan : affiché à part à la clôture.
  return attendances
    .filter(({ status }) => status !== "EXCUSED")
    .map(({ id, status, recordedAt, student: { user } }) => ({
      id,
      status,
      recordedAt,
      name: getFullName(user.firstName, user.lastName) || "Étudiant sans nom",
    }));
}

/** Un retard compte comme une présence (cf. services/attendance/policy.ts). */
export function isPresentStatus(status: AttendanceStatus): boolean {
  return status === "PRESENT" || status === "LATE";
}

export function sortAttendanceRows(rows: AttendanceRow[], sort: AttendanceSort): AttendanceRow[] {
  return [...rows].sort((a, b) => {
    const comparison =
      sort === "name"
        ? a.name.localeCompare(b.name, "fr", { sensitivity: "base" })
        : new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime();
    // Départage sur l'id : ordre stable d'un poll à l'autre.
    return comparison || a.id.localeCompare(b.id);
  });
}

export function getPendingAttendanceIds(rows: AttendanceRow[]): string[] {
  return rows.filter((row) => row.status === "PENDING").map((row) => row.id);
}
