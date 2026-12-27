// Rappels avant cours et demandes de clôture, appelés par le déclencheur planifié.
import { Resource } from '@/generated/prisma/browser'
import {
  getSchedulesAwaitingClosure,
  getSchedulesAwaitingValidation,
  getSchedulesStartingBetween,
} from '@/services/schedule/server'
import { AUTO_CLOSE_DELAY } from '@/services/session/constants'
import { resolveScheduleStudentAttendees } from '../audiences'
import {
  AUTO_CLOSED_NOTICE_WINDOW,
  COURSE_REMINDER_CHOICES,
  DEFAULT_TIMEZONE,
} from '../reminder.constants'
import { getCourseReminderDelays } from '../database/notification-preference.queries'
import { getSentDedupeKeys } from '../database/notification.queries'
import {
  getAutoClosedMessage,
  getClosingPromptMessage,
  getCourseReminderMessage,
} from '../messages/session.messages'
import { sendPushNotificationToUserById } from '../push'
import { isCourseReminderDue, resolveClosingPromptRank } from '../reminders'
import type { NotificationPayload } from '../types'

type Planned = {
  userId: string
  payload: NotificationPayload & { dedupeKey: string }
  expiresAt?: Date
}

const MINUTE = 60_000 // millisecondes

async function planCourseReminders(now: Date) {
  const horizon = new Date(now.getTime() + Math.max(...COURSE_REMINDER_CHOICES) * MINUTE)
  const schedules = await getSchedulesStartingBetween(now, horizon)
  const planned: Planned[] = []

  for (const schedule of schedules) {
    const excused = new Set(schedule.attendances.map((a) => a.student.userId))
    // Une séance non confirmée n'est pas visible des étudiants
    const students = schedule.confirmed
      ? (await resolveScheduleStudentAttendees(schedule.id)).userIds.filter((id) => !excused.has(id))
      : []
    const userIds = [schedule.teacher.userId, ...students].filter((id): id is string => !!id)
    const delays = await getCourseReminderDelays(userIds)

    for (const userId of userIds) {
      if (!isCourseReminderDue(schedule.startTime, delays.get(userId) ?? null, now)) continue
      planned.push({
        userId,
        expiresAt: schedule.startTime,
        payload: {
          // L'heure fait partie de la clé : un cours déplacé est rappelé de nouveau
          dedupeKey: `reminder:${schedule.id}:${userId}:${schedule.startTime.toISOString()}`,
          orgId: schedule.orgId,
          title: 'Cours bientôt',
          message: getCourseReminderMessage(
            schedule.course.name,
            schedule.startTime,
            schedule.room.name,
            schedule.organization.settings?.timezone ?? DEFAULT_TIMEZONE,
          ),
          resourceType: Resource.SCHEDULE,
          resourceId: schedule.id,
          kind: 'COURSE_REMINDER',
        },
      })
    }
  }
  return planned
}

async function planClosingPrompts(now: Date) {
  const since = new Date(now.getTime() - AUTO_CLOSE_DELAY * MINUTE)
  const schedules = await getSchedulesAwaitingClosure(since, now)

  return schedules.flatMap((schedule): Planned[] => {
    const rank = resolveClosingPromptRank(schedule.endTime, now)
    const userId = schedule.teacher.userId
    if (!rank || !userId) return []
    return [{
      userId,
      payload: {
        dedupeKey: `close:${schedule.id}:${rank}`,
        orgId: schedule.orgId,
        title: 'Cours terminé',
        message: getClosingPromptMessage(schedule.course.name, rank),
        resourceType: Resource.SCHEDULE,
        resourceId: schedule.id,
        kind: 'CLOSE_SESSION',
      },
    }]
  })
}

/** Séances closes par le système dont les présences restent à valider. */
async function planAutoClosedPrompts(now: Date) {
  const since = new Date(now.getTime() - AUTO_CLOSED_NOTICE_WINDOW * 60 * MINUTE)
  const schedules = await getSchedulesAwaitingValidation(since)

  return schedules.flatMap((schedule): Planned[] => {
    const userId = schedule.teacher.userId
    if (!userId) return []
    return [{
      userId,
      payload: {
        dedupeKey: `autoclose:${schedule.id}`,
        orgId: schedule.orgId,
        title: 'Séance clôturée',
        message: getAutoClosedMessage(schedule.course.name),
        resourceType: Resource.SCHEDULE,
        resourceId: schedule.id,
        // Même destination que la demande de clôture : l'écran des présences
        kind: 'CLOSE_SESSION',
      },
    }]
  })
}

/** Passage du déclencheur (chaque minute). Rejouable : une clé déjà émise est ignorée. */
export async function dispatchSessionReminders(now = new Date()) {
  const planned = [
    ...(await planCourseReminders(now)),
    ...(await planClosingPrompts(now)),
    ...(await planAutoClosedPrompts(now)),
  ]
  if (planned.length === 0) return { emitted: 0 }
  const sent = await getSentDedupeKeys(planned.map((p) => p.payload.dedupeKey))
  const due = planned.filter((p) => !sent.has(p.payload.dedupeKey))

  await Promise.allSettled(
    due.map((p) => sendPushNotificationToUserById(p.userId, p.payload, { expiresAt: p.expiresAt })),
  )
  return { emitted: due.length }
}
