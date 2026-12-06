import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { BRIDGE_SIGNAL_EVENT, BRIDGE_SIGNAL_TIMEOUT, bridgeTopic } from './constants'

export type BridgeSignalInput = {
  orgId: string
  by: string
  channelIds: readonly string[]
}

async function emit({ orgId, by, channelIds }: BridgeSignalInput) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const channel = client.channel(bridgeTopic(orgId))
  try {
    await Promise.allSettled(
      channelIds.map((channelId) =>
        channel.httpSend(BRIDGE_SIGNAL_EVENT, { channelId, by }, { timeout: BRIDGE_SIGNAL_TIMEOUT }),
      ),
    )
  } finally {
    try {
      await client.removeChannel(channel)
    } catch {
      /* La fermeture ne change pas le résultat. */
    }
  }
}

export function signalBridge(input: BridgeSignalInput) {
  const channelIds = [...new Set(input.channelIds)]
  if (channelIds.length === 0) return
  const task = () => emit({ ...input, channelIds }).catch(() => {})
  try {
    after(task)
  } catch {
    // Hors requête, le signal facultatif sera rattrapé par le cycle de sécurité.
  }
}
