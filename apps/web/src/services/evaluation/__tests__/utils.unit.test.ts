import { computeClassAverage, getEvaluationSection, toGradeEntry } from "../utils";
// src/services/evaluation/__tests__/utils.unit.test.ts
import { describe, expect, it } from "vitest";

import { buildTeacherStudentEvaluations, formatGradeResult } from "../utils";

const now = new Date("2026-12-28");

const row = (
  id: string,
  courseId: string,
  datedAt: string,
  grades: { score: number | null; isExcused: boolean }[],
) => ({
  id,
  courseId,
  type: "DEVOIR" as const,
  title: id,
  coefficient: 1,
  maxScore: 20,
  datedAt: new Date(datedAt),
  grades: grades.map((grade) => ({ ...grade, comment: null })),
});

describe("suivi des évaluations d'un étudiant", () => {
  const rows = [
    row("future", "a", "2027-01-10", []),
    row("en-attente", "a", "2026-12-20", []),
    row("zero", "a", "2026-12-10", [{ score: 0, isExcused: false }]),
    row("notee", "a", "2026-12-01", [{ score: 15, isExcused: false }]),
    row("autre-cours", "b", "2026-12-01", [{ score: 2, isExcused: false }]),
  ];

  it("ne garde que le cours choisi et masque les évaluations à venir", () => {
    const result = buildTeacherStudentEvaluations(rows, "a", now);
    expect(result.evaluations.map(({ id }) => id)).toEqual(["en-attente", "zero", "notee"]);
    expect(result).toMatchObject({ average: 7.5, counted: 2, isBelow: true });
  });

  it("reste vide sans cours", () => {
    expect(buildTeacherStudentEvaluations(rows, null, now)).toMatchObject({ average: null, evaluations: [] });
  });

  it("formate la note, l'absence de note et la dispense", () => {
    expect(formatGradeResult(null, 20)).toBe("– / 20");
    expect(formatGradeResult({ score: 12, isExcused: true }, 20)).toBe("-/-");
    expect(formatGradeResult({ score: 7.5, isExcused: false }, 10)).toBe("7,5 / 10");
  });
});

describe("liste et feuille de notes", () => {
  const course = { class: { studentEnrollments: [{ id: "a" }, { id: "b" }] } };
  const now = new Date("2026-01-10");
  const later = new Date("2026-02-01");

  it("classe une évaluation selon sa date et sa saisie", () => {
    const graded = (id: string) => ({ enrollmentId: id, score: 10, isExcused: false });
    expect(getEvaluationSection({ datedAt: later, grades: [], course }, now)).toBe("upcoming");
    expect(getEvaluationSection({ datedAt: later, grades: [graded("a")], course }, now)).toBe("toGrade");
    expect(getEvaluationSection({ datedAt: now, grades: [graded("a"), graded("b")], course }, now)).toBe("graded");
  });

  it("ignore un dispensé dans la moyenne de classe", () => {
    const grades = [{ score: 10, isExcused: false }, { score: 2, isExcused: true }];
    expect(computeClassAverage(grades, 10)).toBe(20);
  });

  it("lit la virgule et conserve la note d'un dispensé", () => {
    expect(toGradeEntry("a", { score: "12,5", isExcused: true, comment: " " })).toMatchObject({
      score: 12.5,
      isExcused: true,
      comment: null,
    });
  });
});
