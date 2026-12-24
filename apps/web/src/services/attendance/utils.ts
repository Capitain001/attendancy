// src/services/attendance/utils.ts

interface ClosingAttendance {
  id: string;
  studentId: string;
  status: string;
}

/**
 * Décide des présences à figer à la clôture.
 * Priorité : « marqué présent » par le prof > « retiré » > statut actuel.
 * EXCUSED n'est jamais modifié ; un id étranger à la séance est sans effet.
 */
export function planClosingStatuses<A extends ClosingAttendance, E extends { studentId: string }>({
  existing,
  expected,
  excludedIds,
  presentStudentIds,
}: {
  existing: A[];
  expected: E[];
  excludedIds: readonly string[];
  presentStudentIds: readonly string[];
}) {
  const excluded = new Set(excludedIds);
  const markedPresent = new Set(presentStudentIds);
  const recorded = new Set(existing.map((a) => a.studentId));
  const missing = expected.filter((e) => !recorded.has(e.studentId));

  return {
    toPresent: existing.filter((a) =>
      markedPresent.has(a.studentId)
        ? a.status === "PENDING" || a.status === "ABSENT"
        : a.status === "PENDING" && !excluded.has(a.id),
    ),
    toAbsent: existing.filter(
      (a) => a.status === "PENDING" && excluded.has(a.id) && !markedPresent.has(a.studentId),
    ),
    toCreatePresent: missing.filter((e) => markedPresent.has(e.studentId)),
    toCreateAbsent: missing.filter((e) => !markedPresent.has(e.studentId)),
  };
}
