import { describe, expect, it } from "vitest";
import { getPendingAttendanceIds, isPresentStatus, sortAttendanceRows, type AttendanceRow } from "../buildAttendanceRows";

const rows: AttendanceRow[] = [
  { id: "b", name: "Zoé", status: "LATE", recordedAt: "2026-12-22T08:00:00Z" },
  { id: "a", name: "Émile", status: "PENDING", recordedAt: "2026-12-22T08:00:00Z" },
  { id: "c", name: "Afi", status: "ABSENT", recordedAt: "2026-12-22T07:00:00Z" },
];
const ids = (list: AttendanceRow[]) => list.map((row) => row.id);

describe("lignes de présence", () => {
  it("trie par arrivée et départage sur l'id", () => {
    expect(ids(sortAttendanceRows(rows, "recordedAt"))).toEqual(["c", "a", "b"]);
  });
  it("trie par nom avec les accents à leur place", () => {
    expect(ids(sortAttendanceRows(rows, "name"))).toEqual(["c", "a", "b"]);
  });
  it("compte un retard parmi les présents", () => {
    expect(ids(rows.filter((row) => isPresentStatus(row.status)))).toEqual(["b"]);
  });
  it("ne propose à la confirmation que les PENDING", () => {
    expect(getPendingAttendanceIds(rows)).toEqual(["a"]);
  });
});
