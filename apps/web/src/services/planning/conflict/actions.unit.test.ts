import { decode, encode } from '@attendancy/rpc/codec'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }))

vi.mock('@/services/auth', () => ({
  authAccess: async () => ({ data: { orgId: '00000000-0000-4000-8000-000000000001' } }),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: queryRaw } }))
const { checkConflicts } = vi.hoisted(() => ({ checkConflicts: vi.fn() }))
vi.mock('./check/conflicts', () => ({ checkConflicts }))

import { checkAvailabilityAction, checkConflictsAction } from './actions'

const roomId = '00000000-0000-4000-8000-000000000002'
// Forme reçue par l'action après passage par le codec RPC.
const call = (start: unknown, end: unknown) =>
  checkAvailabilityAction(
    decode(encode({ start, end, rooms: [{ id: roomId }], teachers: [], classes: [] })!) as never,
  )

describe('checkAvailabilityAction via RPC', () => {
  beforeEach(() => queryRaw.mockReset().mockResolvedValue([]))

  it('accepte des Date', async () => {
    const res = await call(new Date('2027-01-04T08:00:00Z'), new Date('2027-01-04T10:00:00Z'))
    expect(res).toMatchObject({ data: { rooms: [{ id: roomId, available: true }] } })
  })

  it.each([
    ['absentes', undefined, undefined],
    ['en chaîne', '2027-01-04T08:00:00Z', '2027-01-04T10:00:00Z'],
    ['invalides', new Date('abc'), new Date('def')],
  ])('rejette des dates %s sans interroger la base', async (_, start, end) => {
    expect(await call(start, end)).toEqual({ error: 'Paramètres invalides.' })
    expect(queryRaw).not.toHaveBeenCalled()
  })
})

describe('checkConflictsAction', () => {
  it('renvoie le rapport avec ses Date', async () => {
    const report = {
      isValid: false,
      conflicts: [{ startTime: new Date('2027-01-04T08:00:00Z'), conflictsWith: null }],
    }
    checkConflicts.mockResolvedValue(report)

    expect(await checkConflictsAction({ occurrences: [] })).toEqual({ data: report })
  })
})
