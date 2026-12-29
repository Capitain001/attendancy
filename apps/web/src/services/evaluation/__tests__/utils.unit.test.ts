import { computeClassAverage, getEvaluationSection, toGradeEntry } from "../utils";
// src/services/evaluation/__tests__/utils.unit.test.ts
import { describe, expect, it } from "vitest";

import { buildTeacherStudentEvaluations, formatGradeResult } from "../utils";

const now = new Date("2026-12-28");

const row = (
  id: string,
  courseId: string,
  datedAt: string,
  grades: { status: "GRADED" | "ABSENT"; score: number | null }[],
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
    row("absent", "a", "2026-12-10", [{ status: "ABSENT", score: null }]),
    row("notee", "a", "2026-12-01", [{ status: "GRADED", score: 15 }]),
    row("autre-cours", "b", "2026-12-01", [{ status: "GRADED", score: 2 }]),
  ];

  it("ne garde que le cours choisi et masque les évaluations à venir", () => {
    const result = buildTeacherStudentEvaluations(rows, "a", now);
    expect(result.evaluations.map(({ id }) => id)).toEqual(["en-attente", "absent", "notee"]);
    expect(result).toMatchObject({ average: 7.5, counted: 2, isBelow: true });
  });

  it("reste vide sans cours", () => {
    expect(buildTeacherStudentEvaluations(rows, null, now)).toMatchObject({ average: null, evaluations: [] });
  });

  it("affiche le statut quand il n'y a pas de note", () => {
    expect(formatGradeResult(null, 20)).toBe("En attente");
    expect(formatGradeResult({ status: "ABSENT" }, 20)).toBe("Absent");
    expect(formatGradeResult({ status: "GRADED", score: 7.5 }, 10)).toBe("7,5 / 10");
  });
});

describe("liste et feuille de notes", () => {
  const course = { class: { studentEnrollments: [{ id: "a" }, { id: "b" }] } };
  const now = new Date("2026-01-10");
  const later = new Date("2026-02-01");

  it("classe une évaluation selon sa date et sa saisie", () => {
    const graded = (id: string) => ({ enrollmentId: id, status: "GRADED" as const });
    expect(getEvaluationSection({ datedAt: later, grades: [], course }, now)).toBe("upcoming");
    expect(getEvaluationSection({ datedAt: later, grades: [graded("a")], course }, now)).toBe("toGrade");
    expect(getEvaluationSection({ datedAt: now, grades: [graded("a"), graded("b")], course }, now)).toBe("graded");
  });

  it("compte un absent pour zéro dans la moyenne de classe", () => {
    expect(computeClassAverage([{ status: "GRADED", score: 10 }, { status: "ABSENT" }], 10)).toBe(10);
  });

  it("lit la virgule et retire la note hors statut « Noté »", () => {
    expect(toGradeEntry("a", { status: "GRADED", score: "12,5", comment: " " })).toMatchObject({
      score: 12.5,
      comment: null,
    });
    expect(toGradeEntry("a", { status: "ABSENT", score: "12", comment: "" }).score).toBeNull();
  });
});
