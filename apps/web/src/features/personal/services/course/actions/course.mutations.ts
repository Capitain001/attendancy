// src/features/personal/services/course/actions/course.mutations.ts
//apps\web\src\features\personal\services\course\actions\course.mutations.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS } from '@/config'
import { createPersonalCourseSchema, updatePersonalCourseSchema } from '../validation'
import type { CreatePersonalCourseInput, UpdatePersonalCourseInput } from '../validation'
import { createPersonalCourse, updatePersonalCourse } from '../database'

export async function createPersonalCourseAction(input: CreatePersonalCourseInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data

  const teacherId = user.organization?.teacherId
  if (!teacherId) return { error: ERRORS.AUTH.FORBIDDEN }

  const parsed = v.safeParse(createPersonalCourseSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  // Les erreurs de contrainte (doublon de cours…) remontent déjà mappées par tryConstraint.
  try {
    return { data: await createPersonalCourse({ ...parsed.output, orgId, teacherId }) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

export async function updatePersonalCourseAction(input: UpdatePersonalCourseInput) {
  // Même garde que la création : prof perso uniquement. orgId vient du token, jamais
  // du body. Pas de teacherId ici : une org perso n'a qu'un prof, et la fonction
  // database filtre déjà par orgId (+ deletedAt: null).
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  // Un seul safeParse sur l'input entier : l'id est vérifié (uuid) au même titre que data
  const parsed = v.safeParse(updatePersonalCourseSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }
  // parsed.output: { courseId: string; data: UpdatePersonalCourseDataOutput }

  // Cours introuvable / d'une autre org : l'erreur remonte déjà mappée par tryConstraint.
  try {
    return { data: await updatePersonalCourse(parsed.output.courseId, orgId, parsed.output.data) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}