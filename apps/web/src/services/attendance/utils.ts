// src/services/attendance/utils.ts
// Transformations pures uniquement (aucun appel).
import { RECENT_SESSIONS_LIMIT } from "./constants";
import {
  CONSECUTIVE_ABSENCES_THRESHOLD,
  computeAttendanceRate,
  countTrailingAbsences,
  isAbsenteeism,
  type AttendanceCounts,
} from "./policy";
import type { TeacherStudentAttendanceRowDto } from "./types";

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

// ─── Fiche étudiant (enseignant) ────────────────────────────────────────────

function countByStatus(rows: readonly TeacherStudentAttendanceRowDto[]) {
  const counts: AttendanceCounts = {};
  for (const { status } of rows) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
}

/**
 * @param rows triées de la plus récente à la plus ancienne
 * @param selectedCourseId cours affiché ; null = aucun cours, rien n'est compté
 */
export function buildTeacherStudentAttendance(
  rows: readonly TeacherStudentAttendanceRowDto[],
  selectedCourseId: string | null,
) {
  const selected = rows.filter(({ schedule }) => schedule.courseId === selectedCourseId);

  const counts = countByStatus(selected);
  const { rate, total } = computeAttendanceRate(counts);

  return {
    counts,
    rate,
    total,
    isAbsentee: isAbsenteeism({ rate, denominator: total }),
    hasConsecutiveAbsences:
      countTrailingAbsences(selected.map((row) => row.status)) >= CONSECUTIVE_ABSENCES_THRESHOLD,
    sessions: selected.slice(0, RECENT_SESSIONS_LIMIT).map(({ id, status, schedule }) => ({
      id,
      status,
      startTime: schedule.startTime,
    })),
  };
}
