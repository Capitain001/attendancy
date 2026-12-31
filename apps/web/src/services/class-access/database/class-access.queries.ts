// src/services/class-access/database/class-access.queries.ts
import { cacheLife, cacheTag } from 'next/cache'
import { CACHE } from '@/cache/server/key'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

export const classAccessSelect = {
  classId: true,
  code: true,
  requiresApproval: true,
  openUntil: true,
} as const satisfies Prisma.ClassAccessSelect

const classAccessScanSelect = {
  orgId: true,
  classId: true,
  requiresApproval: true,
  openUntil: true,
  organization: { select: { name: true, slug: true, type: true } },
  class: {
    select: {
      name: true,
      deletedAt: true,
      isActive: true,
      academicYear: { select: { isActive: true } },
    },
  },
} as const satisfies Prisma.ClassAccessSelect

export async function getClassAccess(classId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.CLASS_ACCESS(orgId, classId))
  cacheLife(CACHE.CLASS_ACCESS.life)

  return prisma.classAccess.findUnique({ where: { classId, orgId }, select: classAccessSelect })
}

// Point d'entrée du scan : l'org est inconnue à ce stade, c'est le code qui la donne.
// Pas de cache : l'état doit être celui de l'instant.
export async function getClassAccessByCode(code: string) {
  return prisma.classAccess.findUnique({ where: { code }, select: classAccessScanSelect })
}

// Même état que le scan, pour la décision du prof. Pas de cache.
export function getClassAccessByClassId(
  tx: Prisma.TransactionClient,
  { classId, orgId }: { classId: string; orgId: string },
) {
  return tx.classAccess.findUnique({ where: { classId, orgId }, select: classAccessScanSelect })
}
