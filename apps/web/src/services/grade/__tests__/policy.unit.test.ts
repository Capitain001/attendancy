import { describe, expect, it } from "vitest";

import { getGradeChanges } from "../policy";

describe("getGradeChanges", () => {
  it("ne garde que les notes et dispenses modifiées, avec l'ancienne valeur", () => {
    const previous = [
      { enrollmentId: "a", score: 12, isExcused: false },
      { enrollmentId: "b", score: 8, isExcused: false },
    ];
    const next = [
      { enrollmentId: "a", score: 12, isExcused: false },
      { enrollmentId: "b", score: 8, isExcused: true },
      { enrollmentId: "c", score: null, isExcused: false },
      { enrollmentId: "d", score: 0, isExcused: false },
    ];

    expect(getGradeChanges(previous, next)).toEqual([
      { enrollmentId: "b", before: { score: 8, isExcused: false }, after: { score: 8, isExcused: true } },
      { enrollmentId: "d", before: null, after: { score: 0, isExcused: false } },
    ]);
  });
});
