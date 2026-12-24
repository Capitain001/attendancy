// src/components/session/closing/helpers/resolveAbsentStudents.ts

/** Absents à la fin du cours : non scannés, déjà absents, ou retirés de la liste par le prof. */
export function resolveAbsentStudents<
  S extends { attendanceId: string | null; status: string | null },
>(roster: S[], excludedIds: ReadonlySet<string>): S[] {
  return roster.filter(
    ({ attendanceId, status }) =>
      status === null ||
      status === "ABSENT" ||
      (status === "PENDING" && attendanceId !== null && excludedIds.has(attendanceId)),
  );
}
