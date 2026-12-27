// src/app/api/cron/notifications/route.ts
// Appelée à chaque échéance par pg_cron (post-migrate/cron/notifications.sql).
import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { invalidateEvent } from '@/cache/server/graph'
import { dispatchSessionReminders } from '@/services/notification/server'
import { closeOverdueSessions } from '@/services/session/server'

function hasCronSecret(authorization: string | null): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || !authorization) return false
  const received = Buffer.from(authorization)
  const expected = Buffer.from(`Bearer ${secret}`)
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export async function POST(request: Request) {
  if (!hasCronSecret(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  }
  // Avant les notifications : la demande de validation part dans le même passage
  const closed = await closeOverdueSessions()
  for (const orgId of new Set(closed.map((session) => session.orgId))) {
    await invalidateEvent('SESSION_COMPLETED', orgId)
  }
  return NextResponse.json({ closed: closed.length, ...(await dispatchSessionReminders()) })
}
