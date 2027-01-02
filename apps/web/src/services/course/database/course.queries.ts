// src/services/course/database/course.queries.ts
import { cacheTag, cacheLife } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { CACHE } from '@/cache/server/key';;;

/**
 * Liste légère de tous les cours de l'org (pour sélecteurs, exports…).
 * Ex-`getCourses` — renommé pour que le nom reflète l'action : PAS de
 * filtre classId, contrairement à getCourses désormais.
 */
export async function getAllCourses(orgId: string) {
  'use cache'
  cacheTag(CACHE.COURSE(orgId))
  cacheLife(CACHE.COURSE.life)
  return prisma.course.findMany({
    where: { orgId, deletedAt: null, class: { deletedAt: null } },
    select: { id: true, name: true, classId: true },
    orderBy: { name: 'asc' },
  })
}

/**
 * Lookup léger d'appartenance — retourne l'id du cours + son classId.
 * Exposé pour les services voisins (ex. course-teacher) qui ont besoin de
 * vérifier l'ownership et de connaître le classId pour l'invalidation cache,
 * sans dupliquer un `prisma.course` sur un modèle qu'ils ne possèdent pas.
 */
export async function getCourseClassId(courseId: string, orgId: string) {
  return prisma.course.findFirst({
    where: { id: courseId, orgId, deletedAt: null, class: { deletedAt: null } },
    select: { classId: true },
  })
}

export async function getCourse(courseId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.COURSE(orgId))
  cacheTag(CACHE.COURSE(orgId, courseId))
  cacheLife(CACHE.COURSE.life)
  return prisma.course.findFirst({
    where: { id: courseId, orgId, deletedAt: null, class: { deletedAt: null } },
    select: {
      id: true, name: true, credits: true, durationDone: true, durationTotal: true,
      classId: true, termId: true,
      ueCourse: { select: { id: true, name: true, code: true } },
      teachers: {
        select: {
          id: true, isMain: true, hours: true,
          teacher: {
            select: {
              id: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      },
    },
  })
}

export async function getCourseDetail(courseId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.COURSE(orgId))
  cacheTag(CACHE.COURSE(orgId, courseId))
  cacheLife(CACHE.COURSE.life)
  return prisma.course.findFirst({
    where: { id: courseId, orgId, deletedAt: null, class: { deletedAt: null } },
    select: {
      id: true,
      name: true,
      description: true,
      credits: true,
      durationDone: true,
      durationTotal: true,
      classId: true,
      termId: true,
      term: {
        select: { id: true, name: true },
      },
      class: {
        select: {
          id: true,
          name: true,
          level: true,
          _count: { select: { studentEnrollments: true } },
        },
      },
      ueCourse: {
        select: { id: true, name: true, code: true, credits: true, duration: true },
      },
      teachers: {
        select: {
          id: true,
          teacherId: true,
          isMain: true,
          hours: true,
          teacher: {
            select: {
              id: true,
              user: { select: { firstName: true, lastName: true, avatar_url: true } },
            },
          },
        },
      },
      schedules: {
        where: { deletedAt: null },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          status: true,
          room: { select: { id: true, name: true } },
          attendances: { select: { status: true } },
        },
        orderBy: { startTime: 'asc' },
      },
    },
  })
}

/**
 * Liste enrichie des cours (ueCourse + teachers). classId optionnel :
 * fourni → scope classe (ex-getCoursesByClass) ; omis → toute l'org.
 * Ex-`getCoursesByClass`, fusionné ici pour que le nom reflète l'action
 * réelle (getCourses = "les cours, éventuellement filtrés"), symétrique
 * à getAllCourses (jamais filtré).
 */
export async function getCourses(orgId: string, classId?: string, limit?: number) {
  'use cache'
  cacheTag(CACHE.COURSE(orgId))
  if (classId) cacheTag(CACHE.COURSE(orgId, classId))
  cacheLife(CACHE.COURSE.life)
  return prisma.course.findMany({
    where: { orgId, deletedAt: null, class: { deletedAt: null }, ...(classId ? { classId } : {}) },
    select: {
      id: true, name: true, credits: true,
      durationDone: true, durationTotal: true,
      classId: true, termId: true,
      ueCourse: {
        select: { id: true, name: true, code: true },
      },


      teachers: {
        select: {
          id: true, isMain: true, hours: true,
          teacher: {
            select: {
              id: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      },
    },
    orderBy: { name: 'asc' },
    ...(limit ? { take: limit } : {}),
  })
}

/** Le semestre du cours est-il clôturé ? Sans semestre : non. */
export async function isCourseTermLocked(courseId: string, orgId: string) {
  return (await prisma.course.count({ where: { id: courseId, orgId, term: { lockedAt: { not: null } } } })) > 0
}

/** Le cours existe-t-il, non supprimé, dans cette organisation ? */
export async function isCourseInOrg(courseId: string, orgId: string) {
  return (await prisma.course.count({ where: { id: courseId, orgId, deletedAt: null, class: { deletedAt: null } } })) > 0
}
