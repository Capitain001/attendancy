'use server'

import * as v from 'valibot'
import { authAccess } from '@/modules/auth'
import { buildError } from '@/utils/server/error'
import { closeClassAccess, openClassAccess, renewClassAccess, setClassAccessApproval } from '../database'
import { classAccessApprovalSchema, classAccessTargetSchema } from '../validation'
import type { ClassAccessApprovalInput, ClassAccessTargetInput } from '../validation'

export async function openClassAccessAction(input: ClassAccessTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classAccessTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await openClassAccess(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function closeClassAccessAction(input: ClassAccessTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classAccessTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await closeClassAccess(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function renewClassAccessAction(input: ClassAccessTargetInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classAccessTargetSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await renewClassAccess(parsed.output.classId, auth.data.orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function setClassAccessApprovalAction(input: ClassAccessApprovalInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }

  const parsed = v.safeParse(classAccessApprovalSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await setClassAccessApproval(parsed.output.classId, auth.data.orgId, parsed.output.requiresApproval) }
  } catch (e) {
    return buildError(e)
  }
}
