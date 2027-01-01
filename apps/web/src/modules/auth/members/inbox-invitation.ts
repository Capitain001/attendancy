// src/modules/auth/members/inbox-invitation.ts
//apps\web\src\modules\auth\members\inbox-invitation.ts
//action sur une invitation via inbox (notification intern)
'use server'

import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import * as v from 'valibot'
import { prisma } from '@/lib/prisma'
import { getUserInfo } from '@/modules/user'
import { setUserAccess } from '@/modules/user/access'
import { injectRoleProfileId } from '@/modules/user/profile'
import { getOrganizationRolePath } from '@/config/redirects'
import { invalidateEvent } from '@/cache/server/graph'
import { Action, Prisma, Resource, Role } from '@/generated/prisma/client'
import { logAuditAsync } from '@/utils/server'
import type { DatabaseInvitationDetails } from '@/types/invitation'

import {
  setInvitationNotificationStatus,
  createInvitationNotification,
} from '@/services/notification/server'
import { ensureUserOrganization, getOrganizationSnapshot } from '@/services/user-organization/server'
import { ensureParentRelation } from '@/services/parent-relation/server'
import { revokePendingInvitationsForResource } from '@/modules/invitation/server'
import {
  createRoleSpecificEntity,
  assignFunctionToUser,
  assignMultipleFunctionsToUser,
  enrollStudentInClass,
} from './utils'
import { readInvitationContext } from '@/modules/invitation/utils'
import { buildInvitationResponsePayload } from '@/services/notification/messages/invitation.messages'

const invitationActionSchema = v.object({
  invitationId: v.pipe(v.string(), v.uuid("ID d'invitation invalide")),
})

// ─── 1. ACCEPTER L'INVITATION ─────────────────────────────────────────────────

export async function acceptInboxInvitationAction(input: { invitationId: string }) {
  const user = await getUserInfo()
  if (!user?.id || !user.email) return { error: 'Non authentifié' }
  const userId = user.id

  const parsed = v.safeParse(invitationActionSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? 'ID invalide' }
  }
  const { invitationId } = parsed.output

  // 1. Lecture préalable & validation d'identité
  const now = new Date()
  const invitation = await prisma.invitation.findFirst({
    where: {
      id: invitationId,
      userId,
      status: 'PENDING',
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: {
      id: true,
      email: true,
      orgId: true,
      role: true,
      details: true,
      resourceId: true,
      resourceType: true,
      organization: {
        select: { id: true, name: true, slug: true, type: true },
      },
    },
  })

  if (!invitation) {
    return { error: 'Invitation introuvable, déjà traitée ou expirée' }
  }

  const details = (invitation.details as DatabaseInvitationDetails) ?? {}
  const role = (invitation.role ?? details.role) as Role | undefined
  if (!role) {
    return { error: 'Invitation invalide : aucun rôle associé' }
  }

  const orgId = invitation.orgId
  const senderId = details.invited_by?.id
  const enrollment = {
    classId:
      invitation.resourceType === Resource.CLASS ? (invitation.resourceId ?? undefined) : undefined,
    groupIds: details.enrollment?.groupIds,
    parentEmail: details.enrollment?.parentEmail,
  }
  const enrolledClassId = role === 'STUDENT' ? enrollment.classId : undefined

  try {
    const { profileId, revokedInvitations } = await prisma.$transaction(
      async (tx) => {
        // A. Claim atomique : verrouille immédiatement l'invitation contre les doubles clics
        const acceptedAt = new Date()
        try {
          await tx.invitation.update({
            where: {
              id: invitation.id,
              userId,
              status: 'PENDING',
              OR: [{ expiresAt: null }, { expiresAt: { gt: acceptedAt } }],
            },
            data: { status: 'ACCEPTED', usedAt: acceptedAt },
          })
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            throw new AppError({ message: 'Invitation déjà traitée ou expirée', code: ERROR_CODES.CONFLICT })
          }
          throw error
        }

        const revokedInvitations =
          invitation.resourceId && invitation.resourceType
            ? await revokePendingInvitationsForResource(tx, {
              orgId,
              email: invitation.email,
              resourceId: invitation.resourceId,
              resourceType: invitation.resourceType,
              acceptedInvitationId: invitation.id,
              revokedAt: acceptedAt,
            })
            : []

        // B. Adhésion à l'org (idempotente ; isMainOrg posé par la DB)
        await ensureUserOrganization(tx, { userId, orgId, role })

        // C. Créer l'entité métier selon le rôle (Teacher, Student, Parent, etc.)
        const profile = await createRoleSpecificEntity(tx, userId, role, orgId)

        // D. Assigner les fonctions
        await assignFunctionToUser(tx, userId, orgId, details.function, details.invited_by?.id)

        if (role === 'DIRECTION' && Array.isArray(details.additionalFunctions)) {
          await assignMultipleFunctionsToUser(
            tx,
            userId,
            orgId,
            details.additionalFunctions,
            details.invited_by?.id,
          )
        }

        // E. Liens spécifiques (Parent / Student)
        if (role === 'PARENT' && details.parentLink?.studentId && profile?.id) {
          await ensureParentRelation(tx, {
            parentId: profile.id,
            studentId: details.parentLink.studentId,
            relation: details.parentLink.relation || 'Parent',
            orgId,
          })
        }

        if (role === 'STUDENT' && profile?.id && enrollment.classId) {
          await enrollStudentInClass(tx, profile.id, enrollment)
        }

        // F. Mettre à jour la notification via le service notification
        const updatedNotif = await setInvitationNotificationStatus(tx, {
          userId,
          invitationId: invitation.id,
          status: 'ACCEPTED',
        })
        const { action, resourceName } = readInvitationContext(updatedNotif?.metadata)

        for (const revokedInvitation of revokedInvitations) {
          if (revokedInvitation.userId) {
            await setInvitationNotificationStatus(tx, {
              userId: revokedInvitation.userId,
              invitationId: revokedInvitation.id,
              status: 'REVOKED',
            })
          }
        }

        // G. Notifier l'émetteur de l'acceptation via le service notification
        if (senderId) {
          await createInvitationNotification(tx, {
            userId: senderId,
            payload: buildInvitationResponsePayload({
              event: 'CONFIRMED',
              invitationId: invitation.id,
              orgId: invitation.orgId,
              orgName: invitation.organization.name,
              sender: { id: userId, name: user.name, email: user.email },
              action,
              resourceId: invitation.resourceId,
              resourceName,
            }),
          })
        }

        return { profileId: profile?.id, revokedInvitations }
      },
      { maxWait: 10000, timeout: 20000 },
    )

    // 2. Post-commit : mise à jour des accès session sans écraser une autre org active
    let sessionWarning: string | undefined
    try {
      const currentUser = await getUserInfo({ refresh: true })
      const hasActiveOrg = !!currentUser?.organization?.id
      const isActiveOrg = currentUser?.organization?.id === orgId

      if (!hasActiveOrg || isActiveOrg) {
        const snapshot =
          (await getOrganizationSnapshot(userId, orgId)) ??
          injectRoleProfileId(
            {
              ...(isActiveOrg ? currentUser?.organization : details.organization),
              id: orgId,
              name: invitation.organization.name,
              slug: invitation.organization.slug ?? undefined,
            },
            role,
            profileId,
          )

        await setUserAccess({
          status: 'ACTIVE',
          organization: snapshot,
          ...(!hasActiveOrg && {
            role,
            function: details.function,
          }),
        })
      } else if (currentUser?.status !== 'ACTIVE') {
        await setUserAccess({ status: 'ACTIVE' })
      }
    } catch (sessionErr) {
      console.error('[acceptInboxInvitationAction] Erreur setUserAccess non bloquante:', sessionErr)
      sessionWarning = 'Adhésion validée, reconnectez-vous si vos accès tardent à s’actualiser.'
    }

    // 3. Post-commit : invalidations de cache
    try {
      await Promise.all([
        ...Array.from(
          new Set([
            userId,
            ...revokedInvitations.flatMap((invitation) =>
              invitation.userId ? [invitation.userId] : [],
            ),
          ]),
          (notificationUserId) => invalidateEvent('NOTIFICATION_READ', notificationUserId),
        ),
        ...(senderId ? [invalidateEvent('NOTIFICATION_CREATED', senderId)] : []),
        ...(enrolledClassId
          ? [invalidateEvent('STUDENT_ENROLLMENT_CREATED', orgId, enrolledClassId)]
          : []),
      ])
    } catch (cacheErr) {
      console.error('[acceptInboxInvitationAction] Erreur invalidation cache:', cacheErr)
    }

    // 4. Audit
    logAuditAsync({
      userId,
      action: Action.CREATE,
      resource: Resource.USER,
      resourceId: invitation.id,
      orgId,
      details: {
        action_type: 'ACCEPT_INVITATION',
        role,
        invitationId: invitation.id,
      },
    })

    const redirectPath = invitation.organization.slug
      ? getOrganizationRolePath(
        {
          slug: invitation.organization.slug,
          type: invitation.organization.type,
        },
        role,
      )
      : '/'

    return {
      data: {
        success: true,
        orgSlug: invitation.organization.slug,
        orgName: invitation.organization.name,
        redirectPath,
        ...(sessionWarning ? { warning: sessionWarning } : {}),
      },
    }
  } catch (error) {
    console.error('[acceptInboxInvitationAction] erreur:', error)
    return {
      error: error instanceof Error ? error.message : 'Erreur lors de l’acceptation',
    }
  }
}

// ─── 2. REFUSER L'INVITATION ─────────────────────────────────────────────────

export async function declineInboxInvitationAction(input: { invitationId: string }) {
  const user = await getUserInfo()
  if (!user?.id) return { error: 'Non authentifié' }
  const userId = user.id

  const parsed = v.safeParse(invitationActionSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? 'ID invalide' }
  }
  const { invitationId } = parsed.output

  const now = new Date()
  let invitation
  try {
    invitation = await prisma.invitation.update({
      where: {
        id: invitationId,
        userId,
        status: 'PENDING',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { status: 'DECLINED', usedAt: now },
      select: {
        id: true,
        orgId: true,
        resourceId: true,
        details: true,
        organization: { select: { name: true } },
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return { error: 'Invitation introuvable, déjà traitée ou expirée' }
    }
    throw error
  }

  const existingDetails = (invitation.details as DatabaseInvitationDetails) ?? {}
  const senderId = existingDetails.invited_by?.id

  try {
    // Les écritures de notification sont secondaires : un échec ne doit pas annuler le refus.
    try {
      await prisma.$transaction(async (tx) => {
        const updatedNotif = await setInvitationNotificationStatus(tx, {
          userId,
          invitationId: invitation.id,
          status: 'DECLINED',
        })
        const { action, resourceName } = readInvitationContext(updatedNotif?.metadata)

        if (senderId) {
          await createInvitationNotification(tx, {
            userId: senderId,
            payload: buildInvitationResponsePayload({
              event: 'REJECTED',
              invitationId: invitation.id,
              orgId: invitation.orgId,
              orgName: invitation.organization?.name ?? 'l’organisation',
              sender: { id: userId, name: user.name, email: user.email },
              action,
              resourceId: invitation.resourceId,
              resourceName,
            }),
          })
        }
      })
    } catch (notificationError) {
      console.error(
        '[declineInboxInvitationAction] notification non mise à jour:',
        notificationError,
      )
    }

    // Invalidation après commit
    try {
      await invalidateEvent('NOTIFICATION_READ', userId)
      if (senderId) {
        await invalidateEvent('NOTIFICATION_CREATED', senderId)
      }
    } catch (e) {
      console.error('[declineInboxInvitationAction] invalidation échouée', e)
    }

    return { data: { success: true } }
  } catch (error) {
    console.error('[declineInboxInvitationAction] erreur:', error)
    return {
      error: error instanceof Error ? error.message : 'Erreur lors du refus',
    }
  }
}
