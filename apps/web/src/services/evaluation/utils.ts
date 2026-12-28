// src/services/evaluation/utils.ts
// Mise en forme des évaluations d'un étudiant. Pur : utilisable dans l'UI.
import { GRADE_STATUS_LABELS } from "./constants";
import {
  AVERAGE_SCALE,
  computeWeightedAverage,
  isBelowPassing,
  isVisibleEvaluation,
  type GradeValue,
} from "./policy";
import type { GetTeacherStudentEvaluationsDto } from "./types";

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
