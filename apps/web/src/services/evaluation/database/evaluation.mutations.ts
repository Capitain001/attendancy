// src/services/evaluation/database/evaluation.mutations.ts
import { prisma } from "@/lib/prisma";
import { tryConstraint } from "@/utils/server/prisma";
import { invalidateEvent } from "@/cache/server/graph";
import { countOrgEnrollments } from "@/services/student-enrollment/server";
import { getGradeError, isMaxScoreAllowed, normalizeScore } from "../policy";
import type {
  CreateEvaluationOutput,
  UpdateEvaluationDataOutput,
  GradeEntryOutput,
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
    const { _max } = await prisma.grade.aggregate({
      where: { evaluationId, evaluation: { orgId } },
      _max: { score: true },
    });
    if (!isMaxScoreAllowed(data.maxScore, _max.score)) {
      throw new Error(`Une note de ${_max.score} est déjà saisie : le barème ne peut pas être inférieur.`);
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

export async function deleteEvaluation(evaluationId: string, orgId: string) {
  const result = await tryConstraint(
    prisma.evaluation.delete({
      where: { id: evaluationId, orgId },
      select: { id: true, courseId: true },
    }),
  );
  await invalidateEvent("EVALUATION_DELETED", orgId, evaluationId);
  return result;
}

export async function upsertGrades(
  evaluationId: string,
  orgId: string,
  grades: GradeEntryOutput[],
) {
  const evaluation = await prisma.evaluation.findFirst({
    where: { id: evaluationId, orgId },
    select: { id: true, maxScore: true },
  });
  if (!evaluation) {
    throw new Error("Évaluation introuvable");
  }

  // Tout est refusé si une seule saisie est invalide : pas d'enregistrement partiel
  for (const grade of grades) {
    const error = getGradeError(grade, evaluation.maxScore);
    if (error) throw new Error(error);
  }

  // Même organisation exigée ; pas la même classe (un rattrapage peut viser une autre classe)
  const enrollmentIds = [...new Set(grades.map((g) => g.enrollmentId))];
  if ((await countOrgEnrollments(enrollmentIds, orgId)) !== enrollmentIds.length) {
    throw new Error("Inscription introuvable");
  }

  const result = await prisma.$transaction(
    grades.map((g) =>
      prisma.grade.upsert({
        where: {
          evaluationId_enrollmentId: {
            evaluationId,
            enrollmentId: g.enrollmentId,
          },
        },
        create: {
          evaluationId,
          enrollmentId: g.enrollmentId,
          status: g.status,
          score: normalizeScore(g),
          comment: g.comment,
        },
        update: {
          status: g.status,
          score: normalizeScore(g),
          comment: g.comment,
        },
        select: { id: true, enrollmentId: true, status: true, score: true },
      }),
    ),
  );

  await invalidateEvent("EVALUATION_UPDATED", orgId, evaluationId);
  return result;
}
