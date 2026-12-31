'use server'

import * as v from 'valibot'
import { authAccess } from '@/modules/auth'
import { buildError } from '@/utils/server/error'
import { getClassRequests } from '../database'
import { classRequestListSchema } from '../validation'
import type { ClassRequestListInput } from '../validation'

export async function getClassRequestsAction(input: ClassRequestListInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classRequestListSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await getClassRequests(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}
