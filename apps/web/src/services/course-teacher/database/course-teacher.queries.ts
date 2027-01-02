// src/services/course-teacher/database/course-teacher.queries.ts
// database/course-teacher.queries.ts
// src/services/course-teacher/database/course-teacher.queries.ts
import { cacheTag, cacheLife } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { CACHE } from '@/cache/server/key';;;
import type { GetTeacherCoursesOutput } from '../validation'

export async function getCourseTeachers(courseId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.COURSE_TEACHER(orgId, courseId))
  cacheLife(CACHE.COURSE_TEACHER.life)
  return prisma.courseTeacher.findMany({
    where: { course: { id: courseId, orgId, deletedAt: null } },
    select: {
      id: true, isMain: true, hours: true,
      teacher: {
        select: {
          id: true,
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      },
    },
  })
}

export async function getCourseTeachersIds(courseId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.COURSE_TEACHER(orgId, courseId))
  cacheLife(CACHE.COURSE_TEACHER.life)
  return prisma.courseTeacher.findMany({
    where: { course: { id: courseId, orgId, deletedAt: null } },
    select: { id: true, teacherId: true, isMain: true },
  })
}

export async function getTeacherCourses(
  teacherId: string,
  orgId: string,
  { classId }: Pick<GetTeacherCoursesOutput, 'classId'> = {},
) {
  'use cache'
  cacheTag(CACHE.TEACHER(orgId, teacherId))
  cacheTag(classId ? CACHE.COURSE(orgId, classId) : CACHE.COURSE(orgId))
  cacheLife(CACHE.TEACHER.life)

  const rows = await prisma.courseTeacher.findMany({
    where: {
      teacherId,
      course: { orgId, deletedAt: null, class: { deletedAt: null }, ...(classId ? { classId } : {}) },
    },
    select: {
      isMain: true,
      hours:true, // ici
      course: { select: { id: true, name: true, class: { select: { id: true, name: true } } } },
    },
    orderBy: { course: { name: 'asc' } },
  })

  return rows.map((r) => ({
    ...r.course,
    isMain: r.isMain,
    hours: r.hours,
  }))
}

/** Cet enseignant est-il affecté à ce cours, dans cette organisation ? (contrôle d'accès, sans cache) */
export async function isCourseTeacher(courseId: string, teacherId: string, orgId: string) {
  const count = await prisma.courseTeacher.count({
    where: { teacherId, course: { id: courseId, orgId, deletedAt: null, class: { deletedAt: null } } },
  })
  return count > 0
}
