import { describe, expect, it } from 'vitest'
import { resolveClassScanOutcome } from './policy'

const scan: Parameters<typeof resolveClassScanOutcome>[0] = {
  isJoinable: true,
  orgRole: null,
  orgStatus: null,
  enrollment: null,
  requestStatus: null,
  requiresApproval: false,
}

describe('resolveClassScanOutcome', () => {
  it.each([
    [{ isJoinable: false }, { kind: 'REFUSED', reason: 'CLOSED' }],
    [{ orgRole: 'TEACHER' as const }, { kind: 'REFUSED', reason: 'ROLE' }],
    [{ enrollment: 'ACTIVE' as const }, { kind: 'ALREADY_ENROLLED' }],
    [{ requestStatus: 'PENDING' as const }, { kind: 'ALREADY_PENDING' }],
    [{ requestStatus: 'REJECTED' as const }, { kind: 'REFUSED', reason: 'REJECTED' }],
    [{ enrollment: 'ENDED' as const, requestStatus: 'ACCEPTED' as const }, { kind: 'REQUEST', status: 'PENDING' }],
    [{ requiresApproval: true }, { kind: 'REQUEST', status: 'PENDING' }],
    [{ orgRole: 'STUDENT' as const }, { kind: 'REQUEST', status: 'ACCEPTED' }],
    [{ orgStatus: 'SUSPENDED' as const, enrollment: 'ACTIVE' as const }, { kind: 'REFUSED', reason: 'SUSPENDED' }],
    [{ orgStatus: 'INACTIVE' as const, enrollment: 'ACTIVE' as const }, { kind: 'REQUEST', status: 'PENDING' }],
    [{ enrollment: 'ACTIVE' as const, requestStatus: 'REJECTED' as const }, { kind: 'ALREADY_ENROLLED' }],
    [{ enrollment: 'ACTIVE' as const, requestStatus: 'PENDING' as const }, { kind: 'ALREADY_ENROLLED' }],
  ])('%o', (patch, expected) => {
    expect(resolveClassScanOutcome({ ...scan, ...patch })).toEqual(expected)
  })
})
