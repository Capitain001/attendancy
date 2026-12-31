// src/services/class-request/policy.ts
// Flux métier des demandes d'accès à une classe. Client-safe.
//
// FLOW
//   1. L'élève scanne (QR, lien ou code saisi)
//   2. class-join rassemble l'état puis appelle resolveClassScanOutcome
//   3. REQUEST → class-join écrit la demande (createClassRequest, dans sa transaction)
//        ACCEPTED : appartenance à l'org, profil élève et inscription dans la même transaction
//        PENDING  : la demande seule, ni appartenance ni inscription
//   4. Le prof accepte ou refuse (decideClassRequest, orchestré par class-join)
//
// Une demande par couple classe et utilisateur : la ligne est réutilisée.
// decidedAt est vide si et seulement si PENDING (CHECK en base) ;
// decidedById est nul si l'entrée est automatique.

import type { ClassRequestStatus, Role } from '@/generated/prisma/browser'

export function resolveClassScanOutcome(scan: {
  isJoinable: boolean // code ouvert, classe active et non supprimée, année ouverte
  orgRole: Role | null // null = pas encore membre
  enrollment: 'ACTIVE' | 'ENDED' | null
  requestStatus: ClassRequestStatus | null
  requiresApproval: boolean
}) {
  if (!scan.isJoinable) return { kind: 'REFUSED', reason: 'CLOSED' } as const
  if (scan.orgRole && scan.orgRole !== 'STUDENT') return { kind: 'REFUSED', reason: 'ROLE' } as const
  if (scan.enrollment === 'ACTIVE') return { kind: 'ALREADY_ENROLLED' } as const
  if (scan.requestStatus === 'PENDING') return { kind: 'ALREADY_PENDING' } as const
  if (scan.requestStatus === 'REJECTED') return { kind: 'REFUSED', reason: 'REJECTED' } as const

  // Élève retiré : le prof revalide, même en entrée automatique.
  const needsReview = scan.enrollment === 'ENDED' || scan.requiresApproval
  return { kind: 'REQUEST', status: needsReview ? 'PENDING' : 'ACCEPTED' } as const
}

// Un refus reste réversible ; on ne refuse qu'une demande en attente.
export const DECIDABLE_FROM = {
  ACCEPTED: ['PENDING', 'REJECTED'],
  REJECTED: ['PENDING'],
} as const satisfies Record<string, readonly ClassRequestStatus[]>
