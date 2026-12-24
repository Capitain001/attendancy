import { describe, expect, it } from "vitest";
import { clearExcludedIds, getExcludedIds, toggleExcludedId } from "./excluded-store";
import { resolveAbsentStudents } from "@/components/session/closing/helpers/resolveAbsentStudents";
import { planClosingStatuses } from "@/services/attendance/utils";

describe("étudiants retirés", () => {
  it("retient, rétablit et efface, même sans localStorage", () => {
    toggleExcludedId("s1", "a");
    toggleExcludedId("s1", "b");
    toggleExcludedId("s1", "a");
    expect([...getExcludedIds("s1")]).toEqual(["b"]);
    expect(getExcludedIds("s2").size).toBe(0);
    clearExcludedIds("s1");
    expect(getExcludedIds("s1").size).toBe(0);
  });

});

const scan = (id: string, studentId: string, status = "PENDING") => ({ id, studentId, status });
const plan = (excludedIds: string[], presentStudentIds: string[]) =>
  planClosingStatuses({
    existing: [scan("a1", "s1"), scan("a2", "s2"), scan("a3", "s3", "EXCUSED")],
    expected: [{ studentId: "s1" }, { studentId: "s2" }, { studentId: "s3" }, { studentId: "s4" }],
    excludedIds,
    presentStudentIds,
  });

describe("planClosingStatuses", () => {
  it("retiré = absent, non-scanneur = absent créé, excusé intact", () => {
    const result = plan(["a2", "a3", "intrus"], []);
    expect(result.toPresent.map((a) => a.id)).toEqual(["a1"]);
    expect(result.toAbsent.map((a) => a.id)).toEqual(["a2"]);
    expect(result.toCreateAbsent).toEqual([{ studentId: "s4" }]);
  });

  it("« marqué présent » l'emporte sur le retrait et sur l'absence de scan", () => {
    const result = plan(["a2"], ["s2", "s4", "s3", "etranger"]);
    expect(result.toPresent.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(result.toAbsent).toEqual([]);
    expect(result.toCreatePresent).toEqual([{ studentId: "s4" }]);
    expect(result.toCreateAbsent).toEqual([]);
  });
});

describe("resolveAbsentStudents", () => {
  it("garde les non-scannés, les absents et les retirés", () => {
    const roster = [
      { attendanceId: null, status: null },
      { attendanceId: "a", status: "PENDING" },
      { attendanceId: "b", status: "PENDING" },
      { attendanceId: "c", status: "EXCUSED" },
      { attendanceId: "d", status: "ABSENT" },
    ];
    expect(resolveAbsentStudents(roster, new Set(["b"])).map((s) => s.attendanceId)).toEqual([null, "b", "d"]);
  });
});
