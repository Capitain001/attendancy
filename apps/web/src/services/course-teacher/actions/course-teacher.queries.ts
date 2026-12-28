// src/services/course-teacher/actions/course-teacher.queries.ts
// actions/course-teacher.queries.ts
'use server'
import { safeParse } from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS } from '@/config'
import { getCourseTeachers, getCourseTeachersIds, getTeacherCourses } from '../database'
import { getTeacherCoursesSchema, type GetTeacherCoursesInput } from '../validation'

export async function getCourseTeachersAction(courseId: string) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  try {
    return { data: await getCourseTeachers(courseId, orgId) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

export async function getCourseTeachersIdAction(courseId: string) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  try {
    return { data: await getCourseTeachersIds(courseId, orgId) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

/**
 * Cours assignés à un enseignant, optionnellement filtrés par classe.
 * - `teacherId` omis → déduit du token (rôle `TEACHER` requis).
 * - `teacherId` différent du token → rôle `DIRECTION` ou `ADMIN` requis.
 */
export async function getTeacherCoursesAction(input: GetTeacherCoursesInput = {}) {
  const parsed = safeParse(getTeacherCoursesSchema, input)
  if (!parsed.success) return { error: parsed.issues[0].message }

  const requestedTeacherId = parsed.output.teacherId
  const auth = await authAccess(requestedTeacherId ? {} : { requiredRole: 'TEACHER' })
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data

  const ownTeacherId = user.organization?.teacherId

  if (requestedTeacherId && requestedTeacherId !== ownTeacherId) {
    const elevated = await authAccess({ requiredRole: ['DIRECTION', 'ADMIN'] })
    if (!elevated.data) return { error: elevated.error }
  }

  const teacherId = requestedTeacherId ?? ownTeacherId
  if (!teacherId) return { error: 'Profil enseignant introuvable.' }

  try {
    return {
      data: await getTeacherCourses(teacherId, orgId, { classId: parsed.output.classId }),
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}
