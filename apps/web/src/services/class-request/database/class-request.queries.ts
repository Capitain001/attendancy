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
  cacheTag(CACHE.USER_ORGANIZATION(orgId)) // le statut du membre change le filtre
  cacheLife(CACHE.CLASS_REQUEST.life)

  const enrolled = {
    student: { some: { orgId, studentEnrollments: { some: { classId, endedAt: null } } } },
  } satisfies Prisma.UserWhereInput

  // Inscrit et non désactivé : sa demande n'a plus rien à décider.
  const settled = {
    ...enrolled,
    userOrganizations: { none: { orgId, status: 'INACTIVE' } },
  } satisfies Prisma.UserWhereInput

  return prisma.classRequest.findMany({
    where: {
      classId,
      orgId,
      OR: [
        { status: 'ACCEPTED', user: enrolled },
        { status: { in: ['PENDING', 'REJECTED'] }, NOT: { user: settled } },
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
