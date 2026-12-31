// src/services/class-request/database/class-request.queries.ts
import { cacheLife, cacheTag } from 'next/cache'
import { CACHE } from '@/cache/server/key'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

export const classRequestSelect = {
  id: true,
  classId: true,
  userId: true,
  status: true,
  createdAt: true,
  decidedAt: true,
  user: { select: { firstName: true, lastName: true, email: true, avatar_url: true } },
} as const satisfies Prisma.ClassRequestSelect

export async function getClassRequests(classId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.CLASS_REQUEST(orgId, classId))
  cacheLife(CACHE.CLASS_REQUEST.life)

  return prisma.classRequest.findMany({
    where: { classId, orgId },
    select: classRequestSelect,
    orderBy: { updatedAt: 'desc' }, // une ligne réutilisée remonte
  })
}
