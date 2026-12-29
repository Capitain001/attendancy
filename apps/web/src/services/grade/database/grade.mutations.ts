// src/services/grade/database/grade.mutations.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { invalidateEvent } from "@/cache/server/graph";
import { countOrgEnrollments } from "@/services/student-enrollment/server";
import { getGradeError } from "@/services/evaluation/policy";
import { getGradeChanges } from "../policy";
import type { GradeEntryOutput } from "../validation";

export async function upsertGrades(
  evaluationId: string,
  orgId: string,
  maxScore: number,
  grades: GradeEntryOutput[],
) {
  // Tout est refusé si une seule saisie est invalide : pas d'enregistrement partiel
  for (const grade of grades) {
    const error = getGradeError(grade, maxScore);
    if (error) throw new AppError({ message: error, code: ERROR_CODES.BAD_REQUEST });
  }

  // Même organisation exigée ; pas la même classe (un rattrapage peut viser une autre classe)
  const enrollmentIds = [...new Set(grades.map((g) => g.enrollmentId))];
  if ((await countOrgEnrollments(enrollmentIds, orgId)) !== enrollmentIds.length) {
    throw new AppError({ message: "Inscription introuvable", code: ERROR_CODES.NOT_FOUND });
  }

  // Lecture des anciennes valeurs dans la même transaction que l'écriture
  const [previous, ...saved] = await prisma.$transaction([
    prisma.grade.findMany({
      where: { evaluationId, evaluation: { orgId }, enrollmentId: { in: enrollmentIds } },
      select: { enrollmentId: true, score: true, isExcused: true },
    }),
    ...grades.map((g) =>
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
          score: g.score,
          isExcused: g.isExcused,
          comment: g.comment,
        },
        update: {
          score: g.score,
          isExcused: g.isExcused,
          comment: g.comment,
        },
        select: { id: true, enrollmentId: true, score: true, isExcused: true },
      }),
    ),
  ]);

  await invalidateEvent("GRADES_SAVED", orgId, evaluationId);
  return { saved, changes: getGradeChanges(previous, saved) };
}

/**
 * Supprime les notes d'une évaluation, dans la transaction de l'appelant, et renvoie
 * les notes et dispenses perdues. L'appelant invalide le cache après le commit.
 */
export async function deleteEvaluationGrades(
  tx: Prisma.TransactionClient,
  evaluationId: string,
  orgId: string,
) {
  const where = { evaluationId, evaluation: { orgId } };

  // Verrou : aucune note ne change entre la lecture et la suppression
  await tx.$queryRaw`
    SELECT g."id" FROM "public"."Grade" g
    JOIN "public"."Evaluation" e ON e."id" = g."evaluationId"
    WHERE g."evaluationId" = ${evaluationId}::uuid AND e."orgId" = ${orgId}::uuid
    FOR UPDATE OF g`;

  const removed = await tx.grade.findMany({
    where: { ...where, OR: [{ score: { not: null } }, { isExcused: true }] },
    select: { enrollmentId: true, score: true, isExcused: true },
  });
  await tx.grade.deleteMany({ where });
  return removed;
}
