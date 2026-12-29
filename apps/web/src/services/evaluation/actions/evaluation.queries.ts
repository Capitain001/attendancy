// src/services/evaluation/actions/evaluation.queries.ts
"use server";

import * as v from "valibot";
import { authEvaluationAccess, canAccessCourse } from "../access";
import { authAccess } from "@/services/auth";
import { isCourseTermLocked } from "@/services/course/server";
import { ERRORS } from "@/config";
import {
  getCourseEvaluations,
  getEvaluationDetail,
  getEvaluation,
  getTeacherStudentEvaluations,
  getTeacherEvaluations,
} from "../database";
import {
  getTeacherStudentEvaluationsSchema,
  type GetTeacherStudentEvaluationsInput,
} from "../validation";
import { mockGetTeacherStudentEvaluations } from "@/data/mocks/mock.evaluation";

const FORBIDDEN = "Vous n'avez pas accès à ce cours.";

export async function getCourseEvaluationsAction(courseId: string) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  try {
    if (!(await canAccessCourse(user, courseId, orgId))) return { error: FORBIDDEN };
    // Clôture lue hors cache : elle n'invalide pas les tags EVALUATION
    const [data, isLocked] = await Promise.all([
      getCourseEvaluations(courseId, orgId),
      isCourseTermLocked(courseId, orgId),
    ]);
    return { data, isLocked };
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
    const isLocked = evaluation ? await isCourseTermLocked(evaluation.courseId, orgId) : false;
    return { data: evaluation && { ...evaluation, isLocked } };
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

/** Évaluations et notes d'un étudiant, limitées aux cours de l'enseignant courant. */
export async function getTeacherStudentEvaluationsAction(input: GetTeacherStudentEvaluationsInput) {
  const auth = await authAccess({ requiredRole: "TEACHER" });
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  const teacherId = user.organization?.teacherId;
  if (!teacherId) return { error: "Profil enseignant introuvable." };

  const parsed = v.safeParse(getTeacherStudentEvaluationsSchema, input);
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? "Données invalides" };

  try {
    return { data: await getTeacherStudentEvaluations({ ...parsed.output, orgId, teacherId }) };
    // return { data: mockGetTeacherStudentEvaluations };
  } catch (error) {
    console.error("[getTeacherStudentEvaluationsAction]", error);
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

/** Évaluations de tous les cours de l'enseignant courant. */
export async function getTeacherEvaluationsAction() {
  const auth = await authAccess({ requiredRole: "TEACHER" });
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  const teacherId = user.organization?.teacherId;
  if (!teacherId) return { error: "Profil enseignant introuvable." };

  try {
    return { data: await getTeacherEvaluations(teacherId, orgId) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}
