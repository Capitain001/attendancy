// src/services/evaluation/utils.ts
// Mise en forme des évaluations d'un étudiant. Pur : utilisable dans l'UI.
import type { GradeStatus } from "@/generated/prisma/browser";
import { getFullName } from "@/lib/utils";
import { GRADE_STATUS_LABELS } from "./constants";
import {
  AVERAGE_SCALE,
  computeWeightedAverage,
  isBelowPassing,
  isVisibleEvaluation,
  toAverageScale,
  type GradeValue,
} from "./policy";
import type {
  GetCourseEvaluationsDto,
  GetEvaluationDetailDto,
  GetTeacherStudentEvaluationsDto,
} from "./types";
import type { GradeEntryOutput } from "./validation";

/**
 * Suivi d'un cours : moyenne et évaluations visibles.
 * @param rows triées de la plus récente à la plus ancienne
 * @param selectedCourseId cours affiché ; null = aucun cours
 */
export function buildTeacherStudentEvaluations(
  rows: GetTeacherStudentEvaluationsDto,
  selectedCourseId: string | null,
  now = new Date(),
) {
  const evaluations = rows
    .filter(({ courseId }) => courseId === selectedCourseId)
    .map(({ grades, ...evaluation }) => ({ ...evaluation, grade: grades[0] ?? null }))
    .filter((evaluation) => isVisibleEvaluation(evaluation, now));

  const { average, counted } = computeWeightedAverage(evaluations);

  return { average, counted, isBelow: isBelowPassing(average), evaluations };
}

const formatNumber = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

export const formatAverage = (average: number) => `${formatNumber(average)} / ${AVERAGE_SCALE}`;

/** Note sur barème si « Noté », sinon le libellé du statut. */
export function formatGradeResult(grade: GradeValue | null, maxScore: number) {
  if (!grade) return GRADE_STATUS_LABELS.PENDING;
  if (grade.status !== "GRADED" || grade.score == null) return GRADE_STATUS_LABELS[grade.status];
  return `${formatNumber(grade.score)} / ${formatNumber(maxScore)}`;
}

export const formatCoefficient = (coefficient: number) => `coef. ${formatNumber(coefficient)}`;

export const formatEvaluationDate = (date: Date) =>
  new Date(date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

// ─── Liste des évaluations d'un cours ───────────────────────────────────────

export type CourseEvaluation = GetCourseEvaluationsDto[number];

export const EVALUATION_SECTIONS = [
  { key: "toGrade", title: "À noter" },
  { key: "upcoming", title: "À venir" },
  { key: "graded", title: "Notées" },
] as const;

type ProgressInput = {
  datedAt: Date;
  grades: readonly { enrollmentId: string; status: GradeStatus }[];
  course: { class: { studentEnrollments: readonly { id: string }[] } };
};

/** Inscrits actifs, et combien ont un résultat (hors « En attente »). */
export function getGradingProgress({ grades, course }: ProgressInput) {
  const entered = new Set(grades.filter((g) => g.status !== "PENDING").map((g) => g.enrollmentId));
  const students = course.class.studentEnrollments;
  return { done: students.filter(({ id }) => entered.has(id)).length, total: students.length };
}

export function getEvaluationSection(evaluation: ProgressInput, now = new Date()) {
  const { done, total } = getGradingProgress(evaluation);
  if (total > 0 && done === total) return "graded";
  const started = evaluation.grades.some((g) => g.status !== "PENDING");
  return !started && evaluation.datedAt.getTime() > now.getTime() ? "upcoming" : "toGrade";
}

/** Moyenne de la classe sur 20, mêmes règles que la moyenne étudiant (absent = 0). */
export function computeClassAverage(
  grades: readonly { status: GradeStatus; score?: number | null }[],
  maxScore: number,
) {
  const values = grades.flatMap((grade) => toAverageScale(grade, maxScore) ?? []);
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
}

// ─── Feuille de notes ───────────────────────────────────────────────────────

export type GradeDraft = { status: GradeStatus; score: string; comment: string };
export type GradeSheetRow = ReturnType<typeof buildGradeSheetRows>[number];

/** Inscrits actifs, plus tout étudiant déjà noté (inscription terminée ou autre classe). */
export function buildGradeSheetRows({ grades, course }: NonNullable<GetEvaluationDetailDto>) {
  const byEnrollment = new Map(grades.map((grade) => [grade.enrollmentId, grade]));
  const enrolled = course.class.studentEnrollments;
  const classIds = new Set(enrolled.map(({ id }) => id));

  return [
    ...enrolled.filter(({ id, endedAt }) => !endedAt || byEnrollment.has(id)),
    ...grades.filter((g) => !classIds.has(g.enrollmentId)).map((g) => g.enrollment),
  ]
    .map(({ id, student: { user } }) => {
      const grade = byEnrollment.get(id);
      return {
        enrollmentId: id,
        user,
        name: getFullName(user.firstName, user.lastName) ?? user.email,
        initial: {
          status: grade?.status ?? "PENDING",
          score: grade?.score?.toString() ?? "",
          comment: grade?.comment ?? "",
        } satisfies GradeDraft as GradeDraft,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function toGradeEntry(enrollmentId: string, { status, score, comment }: GradeDraft) {
  const value = score.trim() === "" ? null : Number(score.replace(",", "."));
  return {
    enrollmentId,
    status,
    score: status === "GRADED" ? value : null,
    comment: comment.trim() || null,
  } satisfies GradeEntryOutput;
}

/** Seules les lignes modifiées : ne pas créer de note pour un étudiant non touché. */
export function buildChangedGradeEntries(
  rows: readonly GradeSheetRow[],
  drafts: Record<string, GradeDraft>,
) {
  return rows.flatMap(({ enrollmentId, initial }) => {
    const draft = drafts[enrollmentId];
    if (!draft) return [];
    const changed =
      draft.status !== initial.status ||
      draft.score !== initial.score ||
      draft.comment !== initial.comment;
    return changed ? [toGradeEntry(enrollmentId, draft)] : [];
  });
}
