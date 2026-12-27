import { prisma } from '@/lib/prisma'

export async function upsertCourseReminderDelay(userId: string, courseReminderDelay: number | null) {
  return prisma.notificationPreference.upsert({
    where: { userId },
    create: { userId, courseReminderDelay },
    update: { courseReminderDelay },
    select: { courseReminderDelay: true },
  })
}
