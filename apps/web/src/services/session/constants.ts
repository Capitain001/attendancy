// src/services/session/constants.ts

export const PAST_SESSIONS_PAGE_SIZE = 20

// Clôture automatique d'une séance oubliée, en minutes après max(fin prévue, démarrage).
// Recopié dans prisma/post-migrate/cron/notifications.sql.
export const AUTO_CLOSE_DELAY = 120
