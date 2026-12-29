// src/services/evaluation/database/evaluation.mutations.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { prisma } from "@/lib/prisma";
import { tryConstraint } from "@/utils/server/prisma";
import { invalidateEvent } from "@/cache/server/graph";
import { deleteEvaluationGrades, getHighestScore } from "@/services/grade/server";
import { isMaxScoreAllowed } from "../policy";
import type {
  CreateEvaluationOutput,
  UpdateEvaluationDataOutput,
} from "../validation";

export async function createEvaluation(data: CreateEvaluationOutput & { orgId: string }) {
  const result = await tryConstraint(
    prisma.evaluation.create({
      data,
      select: { id: true, courseId: true, title: true },
    }),
  );
  await invalidateEvent("EVALUATION_CREATED", data.orgId);
  return result;
}

export async function updateEvaluation(
  evaluationId: string,
  orgId: string,
  data: UpdateEvaluationDataOutput,
) {
  if (data.maxScore !== undefined) {
    const highest = await getHighestScore(evaluationId, orgId);
    if (!isMaxScoreAllowed(data.maxScore, highest)) {
      throw new AppError({ message: `Une note de ${highest} est déjà saisie : le barème ne peut pas être inférieur.`, code: ERROR_CODES.CONFLICT });
    }
  }

  const result = await tryConstraint(
    prisma.evaluation.update({
      where: { id: evaluationId, orgId },
      data,
      select: { id: true, courseId: true, title: true },
    }),
  );
  await invalidateEvent("EVALUATION_UPDATED", orgId, evaluationId);
  return result;
}

/**
 * Retire les notes puis l'évaluation, d'un seul tenant (la base refuse la suppression
 * d'une évaluation notée). `confirmedGradeCount` : ce que l'enseignant a accepté de perdre.
 */
export async function deleteEvaluation(
  evaluationId: string,
  orgId: string,
  confirmedGradeCount: number,
) {
  const result = await tryConstraint(
    prisma.$transaction(async (tx) => {
      // Verrou : aucune note ne peut s'ajouter pendant la suppression
      await tx.$queryRaw`SELECT "id" FROM "public"."Evaluation" WHERE "id" = ${evaluationId}::uuid AND "orgId" = ${orgId}::uuid FOR UPDATE`;

      const removedGrades = await deleteEvaluationGrades(tx, evaluationId, orgId);
      // Écart : tout est annulé, notes comprises
      if (removedGrades.length !== confirmedGradeCount) {
        throw new AppError({ message: "Les notes ont changé entre-temps : reprenez la suppression.", code: ERROR_CODES.CONFLICT });
      }

      const evaluation = await tx.evaluation.delete({
        where: { id: evaluationId, orgId },
        select: { id: true, courseId: true },
      });
      return { evaluation, removedGrades };
    }),
  );
  await invalidateEvent("EVALUATION_DELETED", orgId, evaluationId);
  return result;
}
