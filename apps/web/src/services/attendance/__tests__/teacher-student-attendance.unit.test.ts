import { describe, expect, it } from "vitest";
import { buildTeacherStudentAttendance } from "../helpers/teacher-student-attendance";
import type { TeacherStudentAttendanceRowDto } from "../types";

const row = (
  id: number,
  courseId: string,
  status: TeacherStudentAttendanceRowDto["status"],
): TeacherStudentAttendanceRowDto => ({
  id: String(id),
  status,
  schedule: { courseId, startTime: new Date(2026, 0, 30 - id) },
});

describe("buildTeacherStudentAttendance", () => {
  const rows = [
    row(1, "info", "ABSENT"),
    row(2, "maths", "PRESENT"),
    row(3, "info", "ABSENT"),
    row(4, "info", "ABSENT"),
    row(5, "info", "PRESENT"),
  ];

  it("counts the selected course only and flags its consecutive absences", () => {
    const result = buildTeacherStudentAttendance(rows, "info");
    expect(result.total).toBe(4);
    expect(result.rate).toBe(25);
    expect(result.hasConsecutiveAbsences).toBe(true);
  });

  it("ignores the other courses", () => {
    const result = buildTeacherStudentAttendance(rows, "maths");
    expect(result.rate).toBe(100);
    expect(result.sessions.map((s) => s.id)).toEqual(["2"]);
    expect(result.hasConsecutiveAbsences).toBe(false);
  });

  it("counts nothing without a course", () => {
    const result = buildTeacherStudentAttendance(rows, null);
    expect(result.total).toBe(0);
    expect(result.sessions).toEqual([]);
  });
});
