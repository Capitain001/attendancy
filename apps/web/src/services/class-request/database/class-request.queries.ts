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
  cacheTag(CACHE.STUDENT_ENROLLMENT(orgId, classId)) // un retrait fait ailleurs rafraîchit la liste
  cacheLife(CACHE.CLASS_REQUEST.life)

  return prisma.classRequest.findMany({
    // En attente, ou acceptées dont l'élève est toujours inscrit.
    where: {
      classId,
      orgId,
      OR: [
        { status: 'PENDING' },
        {
          status: 'ACCEPTED',
          user: { student: { some: { orgId, studentEnrollments: { some: { classId, endedAt: null } } } } },
        },
      ],
    },
    select: classRequestSelect,
    orderBy: { updatedAt: 'desc' }, // une ligne réutilisée remonte
  })
}

// Lectures sans cache pour les décisions d'admission.
export function getClassRequestStatus(
  tx: Prisma.TransactionClient,
  { classId, orgId, userId }: { classId: string; orgId: string; userId: string },
) {
  return tx.classRequest.findUnique({
    where: { classId_userId: { classId, userId }, orgId },
    select: { status: true },
  })
}

export function getClassRequestById(
  tx: Prisma.TransactionClient,
  { classRequestId, orgId }: { classRequestId: string; orgId: string },
) {
  return tx.classRequest.findUnique({
    where: { id: classRequestId, orgId },
    select: { classId: true, userId: true, status: true },
  })
}
