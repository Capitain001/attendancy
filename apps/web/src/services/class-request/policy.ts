// src/services/class-request/policy.ts
// Flux métier des demandes d'accès à une classe. Client-safe.
//
// FLOW
//   1. L'élève scanne (QR, lien ou code saisi)
//   2. admission rassemble l'état puis appelle resolveClassScanOutcome
//   3. REQUEST → admission écrit la demande (createClassRequest, dans sa transaction)
//        ACCEPTED : appartenance à l'org, profil élève et inscription dans la même transaction
//        PENDING  : la demande seule, ni appartenance ni inscription
//   4. Le prof accepte ou refuse (decideClassRequest, orchestré par admission)
//
// Une demande par couple classe et utilisateur : la ligne est réutilisée.
// decidedAt est vide si et seulement si PENDING (CHECK en base) ;
// decidedById est nul si l'entrée est automatique.

import type { ClassRequestStatus, Role, UserStatus } from '@/generated/prisma/browser'

export function resolveClassScanOutcome(scan: {
  isJoinable: boolean // code ouvert, classe active et non supprimée, année ouverte
  orgRole: Role | null // null = pas encore membre
  orgStatus: UserStatus | null
  enrollment: 'ACTIVE' | 'ENDED' | null
  requestStatus: ClassRequestStatus | null
  requiresApproval: boolean
}) {
  if (!scan.isJoinable) return { kind: 'REFUSED', reason: 'CLOSED' } as const
  if (scan.orgRole && scan.orgRole !== 'STUDENT') return { kind: 'REFUSED', reason: 'ROLE' } as const
  if (scan.orgStatus === 'SUSPENDED') return { kind: 'REFUSED', reason: 'SUSPENDED' } as const
  // L'inscription active prime sur une demande restée refusée ou en attente.
  const isInactive = scan.orgStatus === 'INACTIVE'
  if (scan.enrollment === 'ACTIVE' && !isInactive) return { kind: 'ALREADY_ENROLLED' } as const
  if (scan.requestStatus === 'REJECTED') return { kind: 'REFUSED', reason: 'REJECTED' } as const
  if (scan.requestStatus === 'PENDING') return { kind: 'ALREADY_PENDING' } as const

  // Élève retiré ou membre inactif : le prof revalide, même en entrée automatique.
  const needsReview = scan.requiresApproval || scan.enrollment === 'ENDED' || isInactive
  return { kind: 'REQUEST', status: needsReview ? 'PENDING' : 'ACCEPTED' } as const
}

// Un refus reste réversible ; on ne refuse qu'une demande en attente.
export const DECIDABLE_FROM = {
  ACCEPTED: ['PENDING', 'REJECTED'],
  REJECTED: ['PENDING'],
} as const satisfies Record<string, readonly ClassRequestStatus[]>
