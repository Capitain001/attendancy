// src/services/grade/actions/grade.mutations.ts
"use server";

import { buildError } from '@/utils/server/error'
import * as v from "valibot";
import { ERRORS } from "@/config";
import { logAuditAsync } from "@/services/audit";
import {
  authEvaluationAccess,
  getCourseWriteError,
  getEvaluation,
} from "@/services/evaluation/server";
import { upsertGrades } from "../database";
import { upsertGradesSchema, type UpsertGradesInput } from "../validation";

const FORBIDDEN = "Évaluation introuvable.";

export async function upsertGradesAction(input: UpsertGradesInput) {
  const auth = await authEvaluationAccess();
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(upsertGradesSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }

  try {
    const evaluation = await getEvaluation(parsed.output.evaluationId, orgId);
    if (!evaluation) return { error: FORBIDDEN };
    const denied = await getCourseWriteError(user, evaluation.courseId, orgId);
    if (denied) return { error: denied };

    const result = await upsertGrades(
      parsed.output.evaluationId,
      orgId,
      evaluation.maxScore,
      parsed.output.data.grades,
    );
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "UPDATE",
      resource: "EVALUATION",
      resourceId: parsed.output.evaluationId,
      actor: { name: user.name, email: user.email },
      details: { grades: result.changes },
    });
    return { data: result.saved };
  } catch (error) {
    return buildError(error);
  }
}
