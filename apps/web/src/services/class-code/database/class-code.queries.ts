// src/services/class-code/database/class-code.queries.ts
import { cacheLife, cacheTag } from 'next/cache'
import { CACHE } from '@/cache/server/key'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

export const classCodeSelect = {
  classId: true,
  code: true,
  requiresApproval: true,
  openUntil: true,
} as const satisfies Prisma.ClassCodeSelect

const classCodeScanSelect = {
  orgId: true,
  classId: true,
  requiresApproval: true,
  openUntil: true,
  class: {
    select: {
      name: true,
      deletedAt: true,
      isActive: true,
      academicYear: { select: { isActive: true } },
    },
  },
} as const satisfies Prisma.ClassCodeSelect

export async function getClassCode(classId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.CLASS_CODE(orgId, classId))
  cacheLife(CACHE.CLASS_CODE.life)

  return prisma.classCode.findUnique({ where: { classId, orgId }, select: classCodeSelect })
}

// Point d'entrée du scan : l'org est inconnue à ce stade, c'est le code qui la donne.
// Pas de cache : l'état doit être celui de l'instant.
export async function getClassCodeByCode(code: string) {
  return prisma.classCode.findUnique({ where: { code }, select: classCodeScanSelect })
}
