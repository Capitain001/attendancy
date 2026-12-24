// src/components/session/closing/helpers/resolveExcusedStudents.ts

/** Étudiants dont la permission a été acceptée. La clôture ne change pas leur statut. */
export function resolveExcusedStudents<S extends { status: string | null }>(roster: S[]): S[] {
  return roster.filter(({ status }) => status === "EXCUSED");
}
