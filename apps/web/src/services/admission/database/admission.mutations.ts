// src/services/admission/database/admission.mutations.ts
// Transactions d'admission : aucune requête directe, seulement les primitives des
// services propriétaires. L'appelant invalide les caches après le commit.
import { ERROR_CODES } from '@/config'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { createRoleSpecificEntity, enrollStudentInClass } from '@/modules/auth/members/utils'
import { getClassAccessByClassId } from '@/services/class-access/server'
import { DECIDABLE_FROM, resolveClassScanOutcome } from '@/services/class-request/policy'
import {
  createClassRequest,
  decideClassRequest,
  getClassRequestById,
  getClassRequestStatus,
} from '@/services/class-request/server'
import { getUserClassEnrollment } from '@/services/student-enrollment/server'
import {
  ensureUserOrganization,
  getUserMembership,
  reintegrateUserOrganizationRaw,
} from '@/services/user-organization/server'
import { AppError } from '@/utils/server/error'
import { isClassOpenForEnrollment } from '../policy'

const TRANSACTION_OPTIONS = { maxWait: 10000, timeout: 20000 }

type Member = { userId: string; orgId: string; classId: string }

const conflict = (message: string) => new AppError({ message, code: ERROR_CODES.CONFLICT })

async function enrollMember(tx: Prisma.TransactionClient, { userId, orgId, classId }: Member) {
  await ensureUserOrganization(tx, { userId, orgId, role: 'STUDENT' })
  const student = await createRoleSpecificEntity(tx, userId, 'STUDENT', orgId)
  if (!student) throw conflict('Profil élève non créé')
  await enrollStudentInClass(tx, student.id, { classId })
  return student.id
}

export function joinClass({
  requiresApproval,
  isJoinable,
  ...member
}: Member & { requiresApproval: boolean; isJoinable: boolean }) {
  return prisma.$transaction(async (tx) => {
    const membership = await getUserMembership(tx, member)
    const enrollment = await getUserClassEnrollment(tx, member)
    const request = await getClassRequestStatus(tx, member)

    const outcome = resolveClassScanOutcome({
      isJoinable,
      requiresApproval,
      orgRole: membership?.role ?? null,
      orgStatus: membership?.status ?? null,
      enrollment: enrollment ? (enrollment.endedAt ? 'ENDED' : 'ACTIVE') : null,
      requestStatus: request?.status ?? null,
    })

    // Déjà inscrit : l'identifiant permet de réparer un accès non écrit.
    if (outcome.kind === 'ALREADY_ENROLLED') return { outcome, studentId: enrollment?.studentId }
    if (outcome.kind !== 'REQUEST') return { outcome, studentId: undefined }

    await createClassRequest(tx, { ...member, status: outcome.status })
    const studentId = outcome.status === 'ACCEPTED' ? await enrollMember(tx, member) : undefined
    return { outcome, studentId }
  }, TRANSACTION_OPTIONS)
}

export function decideClassJoin({
  classRequestId,
  orgId,
  decidedById,
  status,
}: {
  classRequestId: string
  orgId: string
  decidedById: string
  status: keyof typeof DECIDABLE_FROM
}) {
  return prisma.$transaction(async (tx) => {
    const request = await getClassRequestById(tx, { classRequestId, orgId })
    const decidable: readonly string[] = DECIDABLE_FROM[status]
    if (!request || !decidable.includes(request.status)) {
      throw conflict('Demande introuvable ou déjà traitée')
    }

    const { classId, userId } = request
    const decision = { classRequestId, orgId, decidedById, status }

    if (status === 'REJECTED') {
      await decideClassRequest(tx, decision)
      return { classId, userId, enrolled: null }
    }

    // Un code fermé n'empêche pas d'accepter.
    const access = await getClassAccessByClassId(tx, { classId, orgId })
    if (!access || !isClassOpenForEnrollment(access.class)) {
      throw conflict('Classe inactive ou année clôturée')
    }

    const membership = await getUserMembership(tx, { userId, orgId })
    if (membership && membership.role !== 'STUDENT') throw conflict('Ce membre n’est pas un élève')
    if (membership?.status === 'SUSPENDED') throw conflict('Ce membre est suspendu')

    await decideClassRequest(tx, decision)
    if (membership?.status === 'INACTIVE') await reintegrateUserOrganizationRaw(tx, { userId, orgId })
    const studentId = await enrollMember(tx, { userId, orgId, classId })

    return { classId, userId, enrolled: { studentId, organization: access.organization } }
  }, TRANSACTION_OPTIONS)
}
