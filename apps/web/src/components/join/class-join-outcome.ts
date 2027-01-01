import type { resolveClassScanOutcome } from '@/services/class-request/policy'

type ClassScanOutcome = ReturnType<typeof resolveClassScanOutcome>

export function resolveClassJoinOutcomeMessage(outcome: ClassScanOutcome) {
  if (outcome.kind === 'ALREADY_ENROLLED') return 'Vous êtes déjà inscrit dans cette classe.'
  if (outcome.kind === 'ALREADY_PENDING') return 'Votre demande attend la réponse du professeur.'
  if (outcome.kind === 'REQUEST') {
    return outcome.status === 'ACCEPTED' ? 'Inscription réussie.' : 'Demande envoyée au professeur.'
  }
  return {
    CLOSED: 'Les inscriptions sont fermées.',
    ROLE: 'Ce compte n’est pas un compte élève dans cet établissement.',
    SUSPENDED: 'Votre accès à cet établissement est suspendu.',
    REJECTED: 'Votre demande a été refusée.',
  }[outcome.reason]
}

// Sans inscription, un nouveau compte serait renvoyé vers la création d'établissement.
export function hasStudentSpaceAccess(outcome: ClassScanOutcome) {
  return outcome.kind === 'ALREADY_ENROLLED' || (outcome.kind === 'REQUEST' && outcome.status === 'ACCEPTED')
}
