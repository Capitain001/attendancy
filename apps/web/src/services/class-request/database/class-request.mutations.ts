// src/services/class-request/database/class-request.mutations.ts
// Primitives avec tx : l'appelant invalide CLASS_REQUEST_CHANGED après le commit.
import type { Prisma } from '@/generated/prisma/client'
import { tryConstraint } from '@/utils/server/prisma'
import { DECIDABLE_FROM } from '../policy'
import type { CreateClassRequestData, DecideClassRequestData } from '../types'
import { classRequestSelect } from './class-request.queries'

export function createClassRequest(
  tx: Prisma.TransactionClient,
  { classId, orgId, userId, status }: CreateClassRequestData,
) {
  const decision = {
    status,
    decidedAt: status === 'PENDING' ? null : new Date(),
    decidedById: null,
  }

  return tryConstraint(tx.classRequest.upsert({
    // Un refus concurrent n'est pas écrasé : la création échoue alors sur l'unicité.
    where: { classId_userId: { classId, userId }, orgId, status: { not: 'REJECTED' } },
    create: { classId, orgId, userId, ...decision },
    update: decision,
    select: classRequestSelect,
  }))
}

// Une demande qui n'est plus dans un statut décidable remonte en « introuvable ».
export function decideClassRequest(
  tx: Prisma.TransactionClient,
  { classRequestId, orgId, decidedById, status }: DecideClassRequestData,
) {
  return tryConstraint(tx.classRequest.update({
    where: { id: classRequestId, orgId, status: { in: [...DECIDABLE_FROM[status]] } },
    data: { status, decidedById, decidedAt: new Date() },
    select: classRequestSelect,
  }))
}
