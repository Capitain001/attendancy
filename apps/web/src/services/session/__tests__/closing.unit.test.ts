// src/services/session/__tests__/closing.unit.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { db, markMock } = vi.hoisted(() => {
  const db = {
    session: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    schedule: { findFirst: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  }
  return { db, markMock: vi.fn() }
})

vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/services/attendance/database/attendance.mutations', () => ({
  markScheduleAbsences: markMock,
}))

import { closeOverdueSessions, endSession, finalizeSession } from '../database/session.mutations'

const endTime = new Date('2026-12-20T10:00:00Z')
const lateCheckIn = new Date('2026-12-20T10:20:00Z')
const actor = { orgId: 'org', teacherId: 'teacher' }

beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db))
  db.session.findUnique.mockResolvedValue({ id: 's1', checkIn: lateCheckIn, durationMinutes: 0, schedule: { endTime } })
  db.session.updateMany.mockResolvedValue({ count: 1 })
})

describe('closeOverdueSessions', () => {
  it('clôture sans toucher aux présences, durée jamais négative', async () => {
    db.session.findMany.mockResolvedValue([{ scheduleId: 'sc1', schedule: { orgId: 'org' } }])

    expect(await closeOverdueSessions()).toEqual([{ scheduleId: 'sc1', orgId: 'org' }])
    expect(markMock).not.toHaveBeenCalled()
    expect(db.session.updateMany).toHaveBeenCalledWith({
      where: { id: 's1', status: 'ACTIVE' },
      data: {
        status: 'COMPLETED',
        checkOut: lateCheckIn,
        checkOutMethod: null,
        endedAutomatically: true,
        durationMinutes: 0,
      },
    })
  })
})

describe('endSession', () => {
  it('ne touche pas le créneau si la séance vient d\'être close', async () => {
    db.session.updateMany.mockResolvedValue({ count: 0 })

    expect(await endSession('sc1')).toBeNull()
    expect(db.schedule.update).not.toHaveBeenCalled()
  })
})

describe('finalizeSession', () => {
  it('applique la liste du prof après une clôture automatique', async () => {
    db.schedule.findFirst.mockResolvedValue({ session: { id: 's1', status: 'COMPLETED' } })
    markMock.mockResolvedValue({ presentUserIds: ['u1'] })

    const result = await finalizeSession('sc1', actor, { presentStudentIds: ['st1'] })

    expect(markMock).toHaveBeenCalledWith('sc1', db, { presentStudentIds: ['st1'] })
    expect(result.alreadyCompleted).toBe(false)
  })

  it('ignore un renvoi sur des présences déjà figées', async () => {
    db.schedule.findFirst.mockResolvedValue({ session: { id: 's1', status: 'COMPLETED' } })
    db.session.updateMany.mockResolvedValue({ count: 0 })

    expect((await finalizeSession('sc1', actor)).alreadyCompleted).toBe(true)
    expect(markMock).not.toHaveBeenCalled()
  })
})
