import { prisma } from '@/lib/prisma'
import { DEFAULT_COURSE_REMINDER_DELAY } from '../reminder.constants'

/** Délai de rappel (minutes) par utilisateur ; null = désactivé. Sans ligne : valeur par défaut. */
export async function getCourseReminderDelays(userIds: string[]) {
  const rows = await prisma.notificationPreference.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, courseReminderDelay: true },
  })
  const byUser = new Map(rows.map((r) => [r.userId, r.courseReminderDelay]))
  return new Map(
    userIds.map((id) => [id, byUser.has(id) ? byUser.get(id)! : DEFAULT_COURSE_REMINDER_DELAY]),
  )
}
