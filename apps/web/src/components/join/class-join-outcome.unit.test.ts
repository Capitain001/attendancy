import { describe, expect, it } from 'vitest'
import { hasStudentSpaceAccess, resolveClassJoinOutcomeMessage } from './class-join-outcome'

describe('résultat d’une demande pour rejoindre une classe', () => {
  it.each([
    [{ kind: 'ALREADY_ENROLLED' } as const, true],
    [{ kind: 'REQUEST', status: 'ACCEPTED' } as const, true],
    [{ kind: 'REQUEST', status: 'PENDING' } as const, false],
    [{ kind: 'ALREADY_PENDING' } as const, false],
    [{ kind: 'REFUSED', reason: 'CLOSED' } as const, false],
  ])('%o', (outcome, hasAccess) => {
    expect(hasStudentSpaceAccess(outcome)).toBe(hasAccess)
    expect(resolveClassJoinOutcomeMessage(outcome)).toBeTruthy()
  })
})
