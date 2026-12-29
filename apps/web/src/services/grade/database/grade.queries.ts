// src/services/grade/database/grade.queries.ts
import { prisma } from "@/lib/prisma";

/** Notes comptées (saisies, non dispensées) d'un étudiant dans une classe. */
export async function getStudentScores(studentId: string, classId: string, orgId: string) {
  return prisma.grade.findMany({
    where: {
      isExcused: false,
      score: { not: null },
      enrollment: { studentId, classId },
      evaluation: { orgId },
    },
    select: { score: true, evaluation: { select: { maxScore: true } } },
  });
}

/** Plus haute note saisie d'une évaluation, ou null. */
export async function getHighestScore(evaluationId: string, orgId: string) {
  const { _max } = await prisma.grade.aggregate({
    where: { evaluationId, evaluation: { orgId } },
    _max: { score: true },
  });
  return _max.score;
}
