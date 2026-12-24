import { describe, expect, it } from "vitest";
import { buildChangedNotes } from "./buildChangedNotes";
import { buildClosingHref } from "./buildClosingHref";
import { formatCourseHoursSentence } from "./formatCourseHoursSentence";
import { resolveAbsentStudents } from "./resolveAbsentStudents";
import { resolveExcusedStudents } from "./resolveExcusedStudents";

describe("clôture de séance", () => {
  it("construit l'adresse de l'écran", () => {
    expect(buildClosingHref("/personal/ecole/teacher/closing", "abc")).toBe(
      "/personal/ecole/teacher/closing/abc",
    );
  });

  it("ne garde que les notes modifiées", () => {
    const students = [
      { studentId: "1", note: "" },
      { studentId: "2", note: "Malade" },
      { studentId: "3", note: "" },
    ];
    expect(buildChangedNotes(students, { "1": "Prévenu", "2": "Malade" })).toEqual([
      { studentId: "1", note: "Prévenu" },
    ]);
  });

  it("compte absents les non scannés et les retirés", () => {
    const roster = [
      { attendanceId: null, status: null },
      { attendanceId: "a", status: "PENDING" },
      { attendanceId: "b", status: "PENDING" },
      { attendanceId: "c", status: "EXCUSED" },
    ];
    expect(resolveAbsentStudents(roster, new Set(["b"]))).toEqual([roster[0], roster[2]]);
  });

  it("isole les excusés", () => {
    const roster = [{ status: null }, { status: "EXCUSED" }];
    expect(resolveExcusedStudents(roster)).toEqual([roster[1]]);
  });

  it("affiche le démarrage réel, sinon l'heure prévue", () => {
    const schedule = {
      courseName: "Algorithmique",
      startTime: new Date(2026, 11, 22, 8, 0),
      endTime: new Date(2026, 11, 22, 10, 0),
      checkIn: new Date(2026, 11, 22, 8, 12),
    };
    expect(formatCourseHoursSentence(schedule)).toBe("de 8 h 12 à 10 h 00");
    expect(formatCourseHoursSentence({ ...schedule, checkIn: null })).toBe("de 8 h 00 à 10 h 00");
  });
});
