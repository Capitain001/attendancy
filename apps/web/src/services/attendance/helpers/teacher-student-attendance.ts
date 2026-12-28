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
 * @param courses cours de l'enseignant dans la classe : seuls ceux-là sont comptés
 * @param selectedCourseId null = tous les cours
 */
export function buildTeacherStudentAttendance(
  rows: readonly TeacherStudentAttendanceRowDto[],
  courses: readonly { id: string; name: string }[],
  selectedCourseId: string | null,
) {
  const byCourse = courses
    .filter(({ id }) => !selectedCourseId || id === selectedCourseId)
    .map(({ id, name }) => ({
      courseId: id,
      courseName: name,
      rows: rows.filter(({ schedule }) => schedule.courseId === id),
    }));
  const names = new Map(byCourse.map(({ courseId, courseName }) => [courseId, courseName]));
  const selected = rows.filter(({ schedule }) => names.has(schedule.courseId));

  const counts = countByStatus(selected);
  const { rate, total } = computeAttendanceRate(counts);

  return {
    counts,
    rate,
    total,
    isAbsentee: isAbsenteeism({ rate, denominator: total }),
    coursesWithConsecutiveAbsences: byCourse
      .filter(
        (course) =>
          countTrailingAbsences(course.rows.map((row) => row.status)) >=
          CONSECUTIVE_ABSENCES_THRESHOLD,
      )
      .map(({ courseId, courseName }) => ({ courseId, courseName })),
    rateByCourse: byCourse.map(({ courseId, courseName, rows }) => ({
      courseId,
      courseName,
      rate: computeAttendanceRate(countByStatus(rows)).rate,
    })),
    sessions: selected.slice(0, RECENT_SESSIONS_LIMIT).map(({ id, status, schedule }) => ({
      id,
      status,
      courseName: names.get(schedule.courseId) ?? "",
      startTime: schedule.startTime,
      isJustified: schedule.justifications.length > 0,
    })),
  };
}
