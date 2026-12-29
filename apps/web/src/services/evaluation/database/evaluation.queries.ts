// src/services/evaluation/database/evaluation.queries.ts
import { cacheTag, cacheLife } from "next/cache";
import { prisma } from "@/lib/prisma";
import { CACHE } from "@/cache/server/key";
import type { GetTeacherStudentEvaluationsOutput } from "../validation";

export async function getCourseEvaluations(courseId: string, orgId: string) {
  "use cache";
  cacheTag(CACHE.EVALUATION(orgId));
  cacheTag(CACHE.EVALUATION(orgId, courseId));
  cacheTag(CACHE.STUDENT_ENROLLMENT(orgId));
  cacheLife(CACHE.EVALUATION.life);

  return prisma.evaluation.findMany({
    where: { courseId, orgId },
    orderBy: { datedAt: "desc" },
    select: {
      id: true,
      courseId: true,
      type: true,
      title: true,
      coefficient: true,
      maxScore: true,
      datedAt: true,
      createdAt: true,
      _count: {
        select: { grades: true },
      },
      grades: {
        select: {
          id: true,
          enrollmentId: true,
          score: true,
          isExcused: true,
        },
      },
      course: {
        select: {
          class: {
            select: { studentEnrollments: { where: { endedAt: null }, select: { id: true } } },
          },
        },
      },
    },
  });
}

export async function getEvaluationDetail(evaluationId: string, orgId: string) {
  "use cache";
  cacheTag(CACHE.EVALUATION(orgId));
  cacheTag(CACHE.EVALUATION(orgId, evaluationId));
  cacheTag(CACHE.STUDENT_ENROLLMENT(orgId));
  cacheLife(CACHE.EVALUATION.life);

  return prisma.evaluation.findFirst({
    where: { id: evaluationId, orgId },
    select: {
      id: true,
      courseId: true,
      type: true,
      title: true,
      coefficient: true,
      maxScore: true,
      datedAt: true,
      course: {
        select: {
          id: true,
          name: true,
          class: {
            select: {
              id: true,
              name: true,
              studentEnrollments: {
                select: {
                  id: true,
                  endedAt: true,
                  student: {
                    select: {
                      id: true,
                      user: {
                        select: {
                          firstName: true,
                          lastName: true,
                          avatar_url: true,
                          email: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      grades: {
        select: {
          id: true,
          enrollmentId: true,
          score: true,
          isExcused: true,
          comment: true,
          enrollment: {
            select: {
              id: true,
              student: {
                select: {
                  id: true,
                  user: {
                    select: {
                      firstName: true,
                      lastName: true,
                      avatar_url: true,
                      email: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}

export async function getEvaluation(evaluationId: string, orgId: string) {
  "use cache";
  cacheTag(CACHE.EVALUATION(orgId));
  cacheTag(CACHE.EVALUATION(orgId, evaluationId));
  cacheLife(CACHE.EVALUATION.life);

  return prisma.evaluation.findFirst({
    where: { id: evaluationId, orgId },
    select: {
      id: true,
      courseId: true,
      type: true,
      title: true,
      coefficient: true,
      maxScore: true,
      datedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

/**
 * Évaluations des cours de l'enseignant dans une classe, avec la seule note de
 * cette inscription (0 ou 1 par évaluation).
 * Sans "use cache" : l'affectation au cours filtre la lecture et son retrait
 * n'invalide pas les tags EVALUATION.
 */
export async function getTeacherStudentEvaluations(
  params: GetTeacherStudentEvaluationsOutput & { orgId: string; teacherId: string },
) {
  const { enrollmentId, classId, orgId, teacherId } = params;

  return prisma.evaluation.findMany({
    where: {
      orgId,
      course: { orgId, classId, deletedAt: null, teachers: { some: { teacherId } } },
    },
    orderBy: { datedAt: "desc" },
    select: {
      id: true,
      courseId: true,
      type: true,
      title: true,
      coefficient: true,
      maxScore: true,
      datedAt: true,
      grades: {
        where: { enrollmentId },
        select: { score: true, isExcused: true, comment: true },
      },
    },
  });
}

/**
 * Évaluations de tous les cours de l'enseignant.
 * Sans "use cache" : le retrait d'une affectation n'invalide pas les tags EVALUATION.
 */
export async function getTeacherEvaluations(teacherId: string, orgId: string) {
  return prisma.evaluation.findMany({
    where: { orgId, course: { orgId, deletedAt: null, teachers: { some: { teacherId } } } },
    orderBy: { datedAt: "desc" },
    select: {
      id: true,
      courseId: true,
      type: true,
      title: true,
      datedAt: true,
      grades: { select: { enrollmentId: true, score: true, isExcused: true } },
      course: {
        select: {
          class: {
            select: { studentEnrollments: { where: { endedAt: null }, select: { id: true } } },
          },
        },
      },
    },
  });
}
