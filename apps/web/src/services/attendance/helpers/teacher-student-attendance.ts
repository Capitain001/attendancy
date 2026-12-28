// src/services/attendance/helpers/teacher-student-attendance.ts
// Mapping pur (aucun appel) des lignes brutes vers la fiche enseignant.
import { RECENT_SESSIONS_LIMIT } from "../constants";
import {
  CONSECUTIVE_ABSENCES_THRESHOLD,
  computeAttendanceRate,
  countTrailingAbsences,
  isAbsenteeism,
  type AttendanceCounts,
} from "../policy";
import type { TeacherStudentAttendanceRowDto } from "../types";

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
