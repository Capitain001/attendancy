// src/services/evaluation/constants.ts
import { EvaluationType } from "@/generated/prisma/browser";

export const EVALUATION_TYPES = Object.values(EvaluationType);

export const EVALUATION_TYPE_LABELS: Record<EvaluationType, string> = {
  [EvaluationType.DEVOIR]: "Devoir",
  [EvaluationType.EXAMEN]: "Examen",
  [EvaluationType.PARTICIPATION]: "Participation",
  [EvaluationType.PROJET]: "Projet",
};
