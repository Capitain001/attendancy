// Règles pures du « quand notifier ». Les délais reçus sont en minutes.
import { AUTO_CLOSE_DELAY } from '@/services/session/constants'
import { CLOSING_FOLLOW_UP_DELAY } from './reminder.constants'

const MINUTE = 60_000 // millisecondes

/** Dû entre `début - délai` et le début : un cours commencé ne se rappelle plus. */
export function isCourseReminderDue(startTime: Date, delay: number | null, now: Date): boolean {
  if (delay === null) return false
  const remaining = startTime.getTime() - now.getTime()
  return remaining > 0 && remaining <= delay * MINUTE
}

/** 1 = première demande, 2 = relance, null = rien à envoyer. */
export function resolveClosingPromptRank(endTime: Date, now: Date): 1 | 2 | null {
  const elapsed = now.getTime() - endTime.getTime()
  if (elapsed < 0 || elapsed > AUTO_CLOSE_DELAY * MINUTE) return null
  return elapsed < CLOSING_FOLLOW_UP_DELAY * MINUTE ? 1 : 2
}
