import { describe, expect, it } from "vitest";
import { filterAndSortAttendanceRows, getPendingAttendanceIds, type AttendanceRow } from "../buildAttendanceRows";
import { resolveFilterTabsVisibility } from "../resolveFilterTabsVisibility";

const rows: AttendanceRow[] = [
  { id: "b", name: "Zoé", status: "LATE", recordedAt: "2026-12-22T08:00:00Z" },
  { id: "a", name: "Émile", status: "PENDING", recordedAt: "2026-12-22T08:00:00Z" },
  { id: "c", name: "Afi", status: "ABSENT", recordedAt: "2026-12-22T07:00:00Z" },
];
const ids = (list: AttendanceRow[]) => list.map((row) => row.id);

describe("filterAndSortAttendanceRows", () => {
  it("trie par arrivée et départage sur l'id", () => {
    expect(ids(filterAndSortAttendanceRows(rows, "ALL", "recordedAt"))).toEqual(["c", "a", "b"]);
  });
  it("trie par nom avec les accents à leur place", () => {
    expect(ids(filterAndSortAttendanceRows(rows, "ALL", "name"))).toEqual(["c", "a", "b"]);
  });
  it("compte un retard parmi les présents", () => {
    expect(ids(filterAndSortAttendanceRows(rows, "PRESENT", "name"))).toEqual(["b"]);
  });
  it("ne propose à la confirmation que les PENDING", () => {
    expect(getPendingAttendanceIds(rows)).toEqual(["a"]);
  });
});

describe("resolveFilterTabsVisibility", () => {
  const scroll = { isVisible: true, previousScrollTop: 100, scrollTop: 130, maxScrollTop: 500 };

  it("replie au scroll vers le bas", () => {
    expect(resolveFilterTabsVisibility(scroll)).toBe(false);
  });
  it("réaffiche au scroll vers le haut", () => {
    expect(resolveFilterTabsVisibility({ ...scroll, isVisible: false, scrollTop: 70 })).toBe(true);
  });
  it("garde les onglets si la liste dépasse à peine", () => {
    expect(resolveFilterTabsVisibility({ ...scroll, previousScrollTop: 10, scrollTop: 40, maxScrollTop: 40 })).toBe(true);
  });
  it("ignore le recalage du scroll en bas de liste", () => {
    expect(resolveFilterTabsVisibility({ ...scroll, isVisible: false, previousScrollTop: 500, scrollTop: 452, maxScrollTop: 452 })).toBe(false);
  });
});
