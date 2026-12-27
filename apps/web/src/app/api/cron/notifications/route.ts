// src/app/api/cron/notifications/route.ts
// Appelée à chaque échéance par pg_cron (post-migrate/cron/notifications.sql).
import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { dispatchSessionReminders } from '@/services/notification/server'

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
  return NextResponse.json(await dispatchSessionReminders())
}
