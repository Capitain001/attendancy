// src/services/evaluation/actions/evaluation.queries.ts
"use server";

import { authEvaluationAccess, canAccessCourse } from "../access";
import { ERRORS } from "@/config";
import {
  getCourseEvaluations,
  getEvaluationDetail,
  getEvaluation,
} from "../database";

const FORBIDDEN = "Vous n'avez pas accès à ce cours.";

export async function getCourseEvaluationsAction(courseId: string) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  try {
    if (!(await canAccessCourse(user, courseId, orgId))) return { error: FORBIDDEN };
    return { data: await getCourseEvaluations(courseId, orgId) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

export async function getEvaluationDetailAction(evaluationId: string) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  try {
    const evaluation = await getEvaluationDetail(evaluationId, orgId);
    // Le droit se juge sur le cours de l'évaluation lue
    if (evaluation && !(await canAccessCourse(user, evaluation.courseId, orgId))) {
      return { error: FORBIDDEN };
    }
    return { data: evaluation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

export async function getEvaluationAction(evaluationId: string) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  try {
    const evaluation = await getEvaluation(evaluationId, orgId);
    // Le droit se juge sur le cours de l'évaluation lue
    if (evaluation && !(await canAccessCourse(user, evaluation.courseId, orgId))) {
      return { error: FORBIDDEN };
    }
    return { data: evaluation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}
