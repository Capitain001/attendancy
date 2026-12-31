'use server'

import * as v from 'valibot'
import { Action, Resource } from '@/generated/prisma/browser'
import { authAccess } from '@/modules/auth'
import { getUserInfo } from '@/modules/user'
import { logAuditAsync } from '@/services/audit'
import { isClassAccessOpen } from '@/services/class-access/policy'
import { getClassAccessByCode } from '@/services/class-access/server'
import { buildError } from '@/utils/server/error'
import { grantStudentOrgAccess } from '../access'
import { decideClassJoin, joinClass } from '../database'
import { invalidateAdmission } from '../invalidation'
import { isClassOpenForEnrollment } from '../policy'
import { signalClassAccess } from '../signal'
import { classCodeSchema, classJoinDecisionSchema } from '../validation'
import type { ClassCodeInput, ClassJoinDecisionInput } from '../validation'

export async function joinClassAction(input: ClassCodeInput) {
  const user = await getUserInfo()
  if (!user?.id) return { error: 'Non authentifié' }
  const userId = user.id

  const parsed = v.safeParse(classCodeSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    const access = await getClassAccessByCode(parsed.output.code)
    if (!access) return { error: 'Code invalide' }
    const { orgId, classId, organization } = access

    const { outcome, studentId } = await joinClass({
      userId,
      orgId,
      classId,
      requiresApproval: access.requiresApproval,
      isJoinable: isClassAccessOpen(access.openUntil, new Date()) && isClassOpenForEnrollment(access.class),
    })

    if (outcome.kind === 'REQUEST') {
      await invalidateAdmission({ orgId, classId, userId, enrolled: outcome.status === 'ACCEPTED' })
      signalClassAccess(classId)
      logAuditAsync({
        userId,
        orgId,
        action: Action.CREATE,
        resource: Resource.CLASS,
        resourceId: classId,
        details: { action_type: 'JOIN_CLASS', status: outcome.status },
      })
    }

    // Après le commit : un échec d'écriture des accès n'annule pas l'inscription.
    let warning: string | undefined
    if (studentId) {
      try {
        await grantStudentOrgAccess(userId, {
          id: orgId,
          name: organization.name,
          slug: organization.slug ?? undefined,
          type: organization.type,
          studentId,
        })
      } catch (e) {
        console.error('[joinClassAction] accès non écrit:', e)
        warning = 'Inscription validée, mais l’accès n’est pas encore actif. Scannez à nouveau le code.'
      }
    }

    return { data: { outcome, className: access.class.name, orgName: organization.name, warning } }
  } catch (e) {
    return buildError(e)
  }
}

export async function decideClassJoinAction(input: ClassJoinDecisionInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER', requiredOrgType: 'PERSONAL' })
  if (!auth.data) return { error: auth.error }
  const { user, orgId } = auth.data

  const parsed = v.safeParse(classJoinDecisionSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }
  const { classRequestId, status } = parsed.output

  try {
    const { classId, userId, enrolled } = await decideClassJoin({
      classRequestId,
      status,
      orgId,
      decidedById: user.id,
    })

    await invalidateAdmission({ orgId, classId, userId, enrolled: enrolled !== null })
    logAuditAsync({
      userId: user.id,
      orgId,
      action: Action.UPDATE,
      resource: Resource.CLASS,
      resourceId: classId,
      actor: { name: user.name, email: user.email },
      details: { action_type: 'DECIDE_CLASS_JOIN', classRequestId, status },
    })

    let warning: string | undefined
    if (enrolled) {
      try {
        await grantStudentOrgAccess(userId, {
          id: orgId,
          name: enrolled.organization.name,
          slug: enrolled.organization.slug ?? undefined,
          type: enrolled.organization.type,
          studentId: enrolled.studentId,
        })
      } catch (e) {
        console.error('[decideClassJoinAction] accès non écrit:', e)
        warning = 'Élève inscrit, mais son accès n’est pas encore actif. Il doit scanner à nouveau le code.'
      }
    }

    return { data: { status, warning } }
  } catch (e) {
    return buildError(e)
  }
}
