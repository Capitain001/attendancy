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
  schedule: { courseId, startTime: new Date(2026, 0, 30 - id), justifications: [] },
});

describe("buildTeacherStudentAttendance", () => {
  const courses = [
    { id: "maths", name: "Maths" },
    { id: "info", name: "Info" },
  ];
  const rows = [
    row(1, "info", "ABSENT"),
    row(2, "maths", "PRESENT"),
    row(3, "info", "ABSENT"),
    row(4, "info", "ABSENT"),
    row(5, "info", "PRESENT"),
    row(6, "autre", "ABSENT"),
  ];

  it("sums the teacher's courses only and flags consecutive absences per course", () => {
    const result = buildTeacherStudentAttendance(rows, courses, null);
    expect(result.total).toBe(5);
    expect(result.rate).toBe(40);
    expect(result.coursesWithConsecutiveAbsences).toEqual([{ courseId: "info", courseName: "Info" }]);
  });

  it("restricts everything to the selected course", () => {
    const result = buildTeacherStudentAttendance(rows, courses, "maths");
    expect(result.rate).toBe(100);
    expect(result.sessions.map((s) => s.id)).toEqual(["2"]);
  });
});
