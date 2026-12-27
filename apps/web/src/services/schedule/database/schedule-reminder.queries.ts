// Lectures du déclencheur planifié : toutes organisations, sans cache. Jamais exposées en action.
import { prisma } from '@/lib/prisma'

const reminderSelect = {
  id: true,
  orgId: true,
  startTime: true,
  endTime: true,
  confirmed: true,
  organization: { select: { settings: { select: { timezone: true } } } },
  course: { select: { name: true } },
  room: { select: { name: true } },
  teacher: { select: { userId: true } },
} as const

/** Séances maintenues, pas encore démarrées, qui commencent dans l'intervalle. */
export async function getSchedulesStartingBetween(after: Date, until: Date) {
  return prisma.schedule.findMany({
    where: { startTime: { gt: after, lte: until }, status: 'PENDING', deletedAt: null, session: null },
    select: {
      ...reminderSelect,
      attendances: { where: { status: 'EXCUSED' }, select: { student: { select: { userId: true } } } },
    },
  })
}

/** Séances démarrées dont l'heure de fin est passée et qui ne sont pas clôturées. */
export async function getSchedulesAwaitingClosure(endedSince: Date, endedUntil: Date) {
  return prisma.schedule.findMany({
    where: {
      endTime: { gte: endedSince, lte: endedUntil },
      deletedAt: null,
      session: { status: 'ACTIVE' },
    },
    select: reminderSelect,
  })
}

/** Séances closes automatiquement dont les présences ne sont pas validées. */
export async function getSchedulesAwaitingValidation(endedSince: Date) {
  return prisma.schedule.findMany({
    where: {
      endTime: { gte: endedSince },
      deletedAt: null,
      session: { status: 'COMPLETED', endedAutomatically: true, attendanceValidatedAt: null },
    },
    select: reminderSelect,
  })
}
