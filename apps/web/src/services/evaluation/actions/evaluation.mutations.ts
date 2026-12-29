// src/services/evaluation/actions/evaluation.mutations.ts
"use server";

import * as v from "valibot";
import { authEvaluationAccess, getCourseWriteError } from "../access";
import { ERRORS } from "@/config";
import {
  createEvaluationSchema,
  updateEvaluationSchema,
  deleteEvaluationSchema,
} from "../validation";
import type {
  CreateEvaluationInput,
  UpdateEvaluationInput,
  DeleteEvaluationInput,
} from "../validation";
import {
  createEvaluation,
  updateEvaluation,
  deleteEvaluation,
  getEvaluation,
} from "../database";
import { logAuditAsync } from "@/services/audit";

const FORBIDDEN = "Évaluation introuvable.";

export async function createEvaluationAction(input: CreateEvaluationInput) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(createEvaluationSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }

  try {
    const denied = await getCourseWriteError(user, parsed.output.courseId, orgId);
    if (denied) return { error: denied };

    const result = await createEvaluation({ ...parsed.output, orgId });
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "CREATE",
      resource: "EVALUATION",
      resourceId: result.id,
      actor: { name: user.name, email: user.email },
    });
    return { data: result };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

export async function updateEvaluationAction(input: UpdateEvaluationInput) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(updateEvaluationSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }

  try {
    const evaluation = await getEvaluation(parsed.output.evaluationId, orgId);
    if (!evaluation) return { error: FORBIDDEN };
    const denied = await getCourseWriteError(user, evaluation.courseId, orgId);
    if (denied) return { error: denied };

    const result = await updateEvaluation(
      parsed.output.evaluationId,
      orgId,
      parsed.output.data,
    );
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "UPDATE",
      resource: "EVALUATION",
      resourceId: result.id,
      actor: { name: user.name, email: user.email },
    });
    return { data: result };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

export async function deleteEvaluationAction(input: DeleteEvaluationInput) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(deleteEvaluationSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }
  const { evaluationId, confirmedGradeCount } = parsed.output;

  try {
    const evaluation = await getEvaluation(evaluationId, orgId);
    if (!evaluation) return { error: FORBIDDEN };
    const denied = await getCourseWriteError(user, evaluation.courseId, orgId);
    if (denied) return { error: denied };

    const result = await deleteEvaluation(evaluationId, orgId, confirmedGradeCount);
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "DELETE",
      resource: "EVALUATION",
      resourceId: evaluationId,
      actor: { name: user.name, email: user.email },
      details: { removedGrades: result.removedGrades },
    });
    return { data: result.evaluation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}
