// src/services/class-access/database/class-access.mutations.ts
import { invalidateEvent } from '@/cache/server/graph'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { tryConstraint } from '@/utils/server/prisma'
import { computeClassAccessOpenUntil, generateClassAccess } from '../utils'
import { classAccessSelect } from './class-access.queries'

export async function openClassAccess(classId: string, orgId: string) {
  const openUntil = computeClassAccessOpenUntil(new Date())

  const classAccess = await tryConstraint(prisma.classAccess.upsert({
    where: { classId, orgId },
    create: { classId, orgId, code: generateClassAccess(), openUntil },
    update: { openUntil }, // le code est conservé
    select: classAccessSelect,
  }))

  await invalidateEvent('CLASS_ACCESS_CHANGED', orgId, classId)
  return classAccess
}

async function updateClassAccess(classId: string, orgId: string, data: Prisma.ClassAccessUpdateInput) {
  const classAccess = await tryConstraint(prisma.classAccess.update({
    where: { classId, orgId },
    data,
    select: classAccessSelect,
  }))

  await invalidateEvent('CLASS_ACCESS_CHANGED', orgId, classId)
  return classAccess
}

export async function closeClassAccess(classId: string, orgId: string) {
  return updateClassAccess(classId, orgId, { openUntil: null })
}

export async function renewClassAccess(classId: string, orgId: string) {
  return updateClassAccess(classId, orgId, { code: generateClassAccess() })
}

export async function setClassAccessApproval(classId: string, orgId: string, requiresApproval: boolean) {
  return updateClassAccess(classId, orgId, { requiresApproval })
}
