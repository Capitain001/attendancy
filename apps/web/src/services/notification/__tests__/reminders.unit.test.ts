import { describe, expect, it } from 'vitest'
import { isCourseReminderDue, resolveClosingPromptRank } from '../reminders'

const now = new Date('2026-12-27T09:00:00Z')
const at = (offset: number) => new Date(now.getTime() + offset * 60_000) // offset en minutes

describe('isCourseReminderDue', () => {
  it('is due from the delay until the start, never after', () => {
    expect(isCourseReminderDue(at(15), 15, now)).toBe(true)
    expect(isCourseReminderDue(at(16), 15, now)).toBe(false)
    expect(isCourseReminderDue(at(0), 15, now)).toBe(false)
    expect(isCourseReminderDue(at(5), null, now)).toBe(false)
  })
})

describe('resolveClosingPromptRank', () => {
  it('asks once, follows up once, then stops', () => {
    expect(resolveClosingPromptRank(at(1), now)).toBeNull()
    expect(resolveClosingPromptRank(at(0), now)).toBe(1)
    expect(resolveClosingPromptRank(at(-30), now)).toBe(2)
    expect(resolveClosingPromptRank(at(-361), now)).toBeNull()
  })
})
