import type { BridgeSignal } from '@attendancy/chat'

export type SignalChannel = {
  on: (
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { payload?: unknown }) => void,
  ) => SignalChannel
  subscribe: (callback: (status: string) => void) => unknown
}

export type SignalClient = {
  channel: (topic: string) => SignalChannel
  removeChannel: (channel: SignalChannel) => Promise<unknown>
}

export type BridgeSignalOptions = {
  client: SignalClient
  topic: string
  event: string
  selfUserId: string
  channels: () => string[]
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
}

export function createBridgeSignal(options: BridgeSignalOptions): BridgeSignal {
  const { client, topic, event, selfUserId, channels, internet } = options

  return {
    subscribe(onWake, onConnection) {
      let current: SignalChannel | null = null
      let stopped = false

      const close = () => {
        const channel = current
        if (!channel) return
        current = null
        try {
          void Promise.resolve(client.removeChannel(channel)).catch(() => {})
        } catch {
          /* La fermeture ne change pas le résultat. */
        }
      }

      const open = () => {
        if (stopped || current || !internet.enabled()) return
        const channel = client.channel(topic)
        current = channel
        channel
          .on('broadcast', { event }, (message) => {
            if (current !== channel) return
            const payload = message.payload
            if (!payload || typeof payload !== 'object') return
            const { channelId, by } = payload as { channelId?: unknown; by?: unknown }
            if (typeof channelId !== 'string' || typeof by !== 'string') return
            if (by === selfUserId || !channels().includes(channelId)) return
            onWake(channelId)
          })
          .subscribe((status) => {
            if (current !== channel) return
            onConnection(status === 'SUBSCRIBED')
          })
      }

      const stopInternet = internet.subscribe(() => {
        if (internet.enabled()) {
          open()
          return
        }
        const wasOpen = current !== null
        close()
        if (wasOpen) onConnection(false)
      })
      open()

      return () => {
        stopped = true
        stopInternet()
        close()
      }
    },
  }
}
