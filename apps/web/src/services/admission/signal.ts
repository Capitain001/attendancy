import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { CLASS_ACCESS_SIGNAL_EVENT, CLASS_ACCESS_SIGNAL_TIMEOUT, classAccessTopic } from './constants'

async function emit(classId: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const channel = client.channel(classAccessTopic(classId))
  try {
    await channel.httpSend(CLASS_ACCESS_SIGNAL_EVENT, {}, { timeout: CLASS_ACCESS_SIGNAL_TIMEOUT })
  } finally {
    await client.removeChannel(channel).catch(() => {})
  }
}

export function signalClassAccess(classId: string) {
  const task = () => emit(classId).catch(() => {})
  try {
    after(task)
  } catch {
    // Hors requête : rattrapé au focus.
  }
}
