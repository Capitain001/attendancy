// src/services/class-code/database/class-code.mutations.ts
import { invalidateEvent } from '@/cache/server/graph'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { tryConstraint } from '@/utils/server/prisma'
import { computeClassCodeOpenUntil, generateClassCode } from '../utils'
import { classCodeSelect } from './class-code.queries'

export async function openClassCode(classId: string, orgId: string) {
  const openUntil = computeClassCodeOpenUntil(new Date())

  const classCode = await tryConstraint(prisma.classCode.upsert({
    where: { classId, orgId },
    create: { classId, orgId, code: generateClassCode(), openUntil },
    update: { openUntil }, // le code est conservé
    select: classCodeSelect,
  }))

  await invalidateEvent('CLASS_CODE_CHANGED', orgId, classId)
  return classCode
}

async function updateClassCode(classId: string, orgId: string, data: Prisma.ClassCodeUpdateInput) {
  const classCode = await tryConstraint(prisma.classCode.update({
    where: { classId, orgId },
    data,
    select: classCodeSelect,
  }))

  await invalidateEvent('CLASS_CODE_CHANGED', orgId, classId)
  return classCode
}

export async function closeClassCode(classId: string, orgId: string) {
  return updateClassCode(classId, orgId, { openUntil: null })
}

export async function renewClassCode(classId: string, orgId: string) {
  return updateClassCode(classId, orgId, { code: generateClassCode() })
}

export async function setClassCodeApproval(classId: string, orgId: string, requiresApproval: boolean) {
  return updateClassCode(classId, orgId, { requiresApproval })
}
