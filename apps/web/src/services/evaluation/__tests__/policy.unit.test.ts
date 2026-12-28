// src/services/evaluation/__tests__/policy.unit.test.ts
import { describe, expect, it } from "vitest";

import { computeWeightedAverage, getGradeError, isMaxScoreAllowed, isVisibleEvaluation } from "../policy";

const graded = (score: number) => ({ status: "GRADED" as const, score });

describe("moyenne", () => {
  it("ramène sur 20 et pondère par les coefficients", () => {
    const result = computeWeightedAverage([
      { coefficient: 1, maxScore: 10, grade: graded(7) },
      { coefficient: 3, maxScore: 20, grade: graded(10) },
    ]);
    expect(result).toEqual({ average: 11, counted: 2 });
  });

  it("compte l'absent zéro et neutralise le dispensé et le non saisi", () => {
    const result = computeWeightedAverage([
      { coefficient: 1, maxScore: 20, grade: graded(16) },
      { coefficient: 1, maxScore: 20, grade: { status: "ABSENT" } },
      { coefficient: 5, maxScore: 20, grade: { status: "EXCUSED" } },
      { coefficient: 5, maxScore: 20, grade: null },
    ]);
    expect(result).toEqual({ average: 8, counted: 2 });
  });

  it("vaut null sans rien à compter", () => {
    expect(computeWeightedAverage([]).average).toBeNull();
  });
});

describe("saisie et visibilité", () => {
  it("refuse une note hors barème ou manquante", () => {
    expect(getGradeError(graded(21), 20)).not.toBeNull();
    expect(getGradeError({ status: "GRADED", score: null }, 20)).not.toBeNull();
    expect(getGradeError(graded(20), 20)).toBeNull();
  });

  it("protège les notes saisies d'un barème réduit", () => {
    expect(isMaxScoreAllowed(10, 14)).toBe(false);
    expect(isMaxScoreAllowed(10, null)).toBe(true);
  });

  it("masque une évaluation à venir sans note", () => {
    const now = new Date("2026-12-28");
    expect(isVisibleEvaluation({ datedAt: new Date("2027-01-10"), grade: null }, now)).toBe(false);
    expect(isVisibleEvaluation({ datedAt: new Date("2026-12-01"), grade: null }, now)).toBe(true);
  });
});
