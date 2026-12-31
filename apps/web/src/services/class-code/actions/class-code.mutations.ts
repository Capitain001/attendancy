'use server'

import * as v from 'valibot'
import { authAccess } from '@/modules/auth'
import { buildError } from '@/utils/server/error'
import { closeClassCode, openClassCode, renewClassCode, setClassCodeApproval } from '../database'
import { classCodeApprovalSchema, classCodeTargetSchema } from '../validation'
import type { ClassCodeApprovalInput, ClassCodeTargetInput } from '../validation'

export async function openClassCodeAction(input: ClassCodeTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classCodeTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await openClassCode(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function closeClassCodeAction(input: ClassCodeTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classCodeTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await closeClassCode(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function renewClassCodeAction(input: ClassCodeTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classCodeTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await renewClassCode(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function setClassCodeApprovalAction(input: ClassCodeApprovalInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classCodeApprovalSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await setClassCodeApproval(parsed.output.classId, auth.data.orgId, parsed.output.requiresApproval) }
  } catch (e) {
    return buildError(e)
  }
}
