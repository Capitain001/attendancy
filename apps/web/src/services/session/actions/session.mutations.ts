// src/services/session/actions/session.mutations.ts
'use server'
import { buildError } from '@/utils/server/error'
import * as v from 'valibot'
import { ERRORS } from '@/config'
import { authAccess } from '@/services/auth'
import { invalidateEvent } from '@/cache/server/graph'
import { NotificationEvent, Resource } from '@/generated/prisma/browser'
import { getAttendanceStatusMessage, sendPushNotificationById } from '@/services/notification/server'
import { assertScheduleAccess, startSession, finalizeSession } from '../database'
import { completeSessionSchema } from '../validation'
import type { CompleteSessionInput } from '../validation'

type StartSessionInput = {
  scheduleId: string
  coords: { lat: number; lng: number } | null
}

export async function startSessionAction({ scheduleId, coords }: StartSessionInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER' })
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data
  const teacherId = user.organization?.teacherId
  if (!teacherId) return { error: 'Profil enseignant introuvable.' }

  try {
    await assertScheduleAccess({ id: scheduleId, orgId, teacherId })
    const data = await startSession(scheduleId, coords)
    invalidateEvent('SESSION_STARTED', orgId)
    return { data }
  } catch (e) {
    return buildError(e)
  }
}

export async function completeSessionAction(input: CompleteSessionInput) {
  const auth = await authAccess({ requiredRole: 'TEACHER' })
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data
  const teacherId = user.organization?.teacherId
  if (!teacherId) return { error: 'Profil enseignant introuvable.' }

  const parsed = v.safeParse(completeSessionSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }
  const { scheduleId, ...closing } = parsed.output

  try {
    const data = await finalizeSession(scheduleId, { orgId, teacherId }, closing)
    invalidateEvent('SESSION_COMPLETED', orgId)
    // Best-effort : une notification en échec n'annule pas la clôture.
    const statuses = [
      ['PRESENT', data.presentUserIds],
      ['ABSENT', data.absentUserIds],
      ['EXCUSED', data.excusedUserIds],
    ] as const
    await Promise.allSettled(
      statuses.flatMap(([status, userIds]) =>
        userIds.map((userId) =>
          sendPushNotificationById(userId, {
            message: getAttendanceStatusMessage(status),
            dedupeKey: `status:${scheduleId}:${userId}`,
            orgId,
            resourceType: Resource.ATTENDANCE,
            resourceId: scheduleId,
            event: NotificationEvent.CONFIRMED,
          }),
        ),
      ),
    )
    return { data }
  } catch (e) {
    return buildError(e)
  }
}
