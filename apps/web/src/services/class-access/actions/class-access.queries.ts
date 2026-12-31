'use server'

import { authAccess } from '@/modules/auth'
import { buildError } from '@/utils/server/error'
import { getClassAccess } from '../database'
import { classAccessTargetSchema } from '../validation'
import type { ClassAccessTargetInput } from '../validation'
import * as v from 'valibot'

export async function getClassAccessAction(input: ClassAccessTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classAccessTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await getClassAccess(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}
