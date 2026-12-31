'use server'

import { authAccess } from '@/modules/auth'
import { buildError } from '@/utils/server/error'
import { getClassCode } from '../database'
import { classCodeTargetSchema } from '../validation'
import type { ClassCodeTargetInput } from '../validation'
import * as v from 'valibot'

export async function getClassCodeAction(input: ClassCodeTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classCodeTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await getClassCode(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}
