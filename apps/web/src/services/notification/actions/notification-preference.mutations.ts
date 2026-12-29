'use server'

import { buildError } from '@/utils/server/error'
import * as v from 'valibot'
import { ERRORS } from '@/config'
import { authAccess } from '@/services/auth'
import { upsertCourseReminderDelay } from '../database'
import { updateCourseReminderSchema, type UpdateCourseReminderInput } from '../validation'

export async function updateCourseReminderPreferenceAction(input: UpdateCourseReminderInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', allowPersonalOrg: true })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(updateCourseReminderSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await upsertCourseReminderDelay(auth.data.user.id, parsed.output.courseReminderDelay) }
  } catch (e) {
    return buildError(e)
  }
}
