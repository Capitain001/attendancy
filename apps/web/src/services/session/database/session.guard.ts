// src/services/session/database/session.guard.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

export async function assertScheduleAccess(
  where: Prisma.ScheduleWhereInput,
) {
  const found = await prisma.schedule.findFirst({
    where: { ...where, deletedAt: null },
    select: { id: true },
  })
  if (!found) throw new AppError({ message: 'Séance introuvable.', code: ERROR_CODES.NOT_FOUND })
}
