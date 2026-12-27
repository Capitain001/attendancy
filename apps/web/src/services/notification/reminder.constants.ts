// Délais en minutes, sauf mention contraire.
export const DEFAULT_COURSE_REMINDER_DELAY = 15
export const COURSE_REMINDER_CHOICES = [5, 10, 15, 30, 60] as const
/** Unique relance de clôture après la fin du cours. */
export const CLOSING_FOLLOW_UP_DELAY = 30
/** En heures : au-delà, une clôture automatique n'est plus signalée. */
export const AUTO_CLOSED_NOTICE_WINDOW = 24
export const DEFAULT_TIMEZONE = 'Africa/Lome'
