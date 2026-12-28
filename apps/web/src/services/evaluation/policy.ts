// src/services/evaluation/policy.ts
// Règles métier des évaluations. Pur (aucun appel) : utilisable côté serveur et UI.
//
// Les notes affichées sont des indicateurs de suivi, pas un résultat de bulletin :
// rattrapage, compensation et validation d'UE ne sont pas gérés ici.

import type { GradeStatus } from "@/generated/prisma/browser";

/** Échelle commune sur laquelle toutes les notes sont ramenées. */
export const AVERAGE_SCALE = 20;

/** Moyenne (sur AVERAGE_SCALE) sous laquelle un signal s'affiche. */
export const PASSING_AVERAGE = 10;

/**
 * Effet de chaque statut sur la moyenne.
 * ABSENT  : absence à l'épreuve, compte zéro.
 * EXCUSED : dispense OU absence justifiée, l'évaluation est neutralisée.
 * PENDING : pas encore saisi.
 */
export const GRADE_EFFECT = {
  GRADED: "score",
  ABSENT: "zero",
  EXCUSED: "excluded",
  PENDING: "excluded",
} as const satisfies Record<GradeStatus, "score" | "zero" | "excluded">;

export type GradeValue = { status: GradeStatus; score?: number | null };

// ─── Calcul ─────────────────────────────────────────────────────────────────

/** Note ramenée sur AVERAGE_SCALE ; null = ne compte pas dans la moyenne. */
export function toAverageScale({ status, score }: GradeValue, maxScore: number) {
  const effect = GRADE_EFFECT[status];
  if (effect === "zero") return 0;
  if (effect === "excluded" || score == null || maxScore <= 0) return null;
  return (score / maxScore) * AVERAGE_SCALE;
}

/**
 * Moyenne pondérée par les coefficients, arrondie au centième.
 * À appeler sur les évaluations d'UN cours : mélanger les cours n'a pas de sens.
 * `grade: null` = aucune note saisie.
 */
export function computeWeightedAverage(
  entries: readonly { coefficient: number; maxScore: number; grade: GradeValue | null }[],
) {
  let points = 0;
  let weight = 0;
  let counted = 0;

  for (const { coefficient, maxScore, grade } of entries) {
    const value = grade ? toAverageScale(grade, maxScore) : null;
    if (value === null) continue;
    points += value * coefficient;
    weight += coefficient;
    counted += 1;
  }

  return { average: weight > 0 ? Math.round((points / weight) * 100) / 100 : null, counted };
}

export const isBelowPassing = (average: number | null) =>
  average !== null && average < PASSING_AVERAGE;

/** Visible dans le suivi d'un étudiant : déjà traitée, ou date passée (« En attente »). */
export function isVisibleEvaluation(
  { datedAt, grade }: { datedAt: Date; grade: GradeValue | null },
  now = new Date(),
) {
  if (grade && grade.status !== "PENDING") return true;
  return datedAt.getTime() <= now.getTime();
}

// ─── Saisie ─────────────────────────────────────────────────────────────────

/** Message d'erreur d'une saisie, ou null si elle est acceptable. */
export function getGradeError({ status, score }: GradeValue, maxScore: number) {
  if (status !== "GRADED") return null;
  if (score == null || !Number.isFinite(score)) return "Une note saisie doit avoir une valeur.";
  if (score < 0 || score > maxScore) return `La note doit être comprise entre 0 et ${maxScore}.`;
  return null;
}

/** Seul le statut GRADED porte une note. */
export const normalizeScore = ({ status, score }: GradeValue) =>
  status === "GRADED" ? (score ?? null) : null;

/** Le barème ne peut pas descendre sous une note déjà saisie. */
export const isMaxScoreAllowed = (maxScore: number, highestScore: number | null) =>
  highestScore === null || maxScore >= highestScore;
