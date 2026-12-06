import { describe, expect, it } from 'vitest'
import { createBridgeSignal, type SignalChannel, type SignalClient } from '../bridge-signal'

const SELF = 'hote-1'
const OTHER = 'autre-1'
const C1 = 'canal-1'
const C2 = 'canal-2'
const TOPIC = 'bridge:org-1'
const EVENT = 'wake'

type FakeChannel = SignalChannel & {
  topic: string
  emit: (payload: unknown) => void
  status: (status: string) => void
}

function fakeClient() {
  const opened: FakeChannel[] = []
  const removed: FakeChannel[] = []
  const client: SignalClient = {
    channel: (topic) => {
      let handler: ((message: { payload?: unknown }) => void) | null = null
      let statusCallback: ((status: string) => void) | null = null
      const channel: FakeChannel = {
        topic,
        on(_type, filter, callback) {
          if (filter.event === EVENT) handler = callback
          return channel
        },
        subscribe(callback) {
          statusCallback = callback
          return channel
        },
        emit: (payload) => handler?.({ payload }),
        status: (status) => statusCallback?.(status),
      }
      opened.push(channel)
      return channel
    },
    removeChannel: async (channel) => {
      removed.push(channel as FakeChannel)
    },
  }
  return { client, opened, removed }
}

function setup(startEnabled = true) {
  const { client, opened, removed } = fakeClient()
  let enabled = startEnabled
  const listeners = new Set<() => void>()
  let hostChannels = [C1]
  const wakes: string[] = []
  const connections: boolean[] = []

  const signal = createBridgeSignal({
    client,
    topic: TOPIC,
    event: EVENT,
    selfUserId: SELF,
    channels: () => hostChannels,
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
  })
  const unsubscribe = signal.subscribe(
    (channelId) => wakes.push(channelId),
    (connected) => connections.push(connected),
  )

  return {
    opened,
    removed,
    wakes,
    connections,
    unsubscribe,
    setChannels: (ids: string[]) => {
      hostChannels = ids
    },
    setInternet: (on: boolean) => {
      enabled = on
      listeners.forEach((cb) => cb())
    },
  }
}

describe('pont : signal temps réel de l’hôte', () => {
  it('rejoint le sujet de l’organisation et signale la liaison selon le statut', () => {
    const t = setup()
    expect(t.opened).toHaveLength(1)
    expect(t.opened[0]!.topic).toBe(TOPIC)
    t.opened[0]!.status('SUBSCRIBED')
    t.opened[0]!.status('CHANNEL_ERROR')
    t.opened[0]!.status('SUBSCRIBED')
    t.opened[0]!.status('TIMED_OUT')
    t.opened[0]!.status('CLOSED')
    expect(t.connections).toEqual([true, false, true, false, false])
  })

  it('un message d’un autre utilisateur dans un canal de l’hôte réveille ce canal', () => {
    const t = setup()
    t.opened[0]!.emit({ channelId: C1, by: OTHER })
    expect(t.wakes).toEqual([C1])
  })

  it('ignore ses propres envois (anti-écho)', () => {
    const t = setup()
    t.opened[0]!.emit({ channelId: C1, by: SELF })
    expect(t.wakes).toEqual([])
  })

  it('ignore un canal qui n’est pas à l’hôte, en suivant la liste courante', () => {
    const t = setup()
    t.opened[0]!.emit({ channelId: C2, by: OTHER })
    expect(t.wakes).toEqual([])
    t.setChannels([C1, C2])
    t.opened[0]!.emit({ channelId: C2, by: OTHER })
    expect(t.wakes).toEqual([C2])
  })

  it('ignore une charge mal formée', () => {
    const t = setup()
    const channel = t.opened[0]!
    channel.emit(undefined)
    channel.emit(null)
    channel.emit('wake')
    channel.emit({})
    channel.emit({ channelId: 5, by: OTHER })
    channel.emit({ channelId: C1 })
    expect(t.wakes).toEqual([])
  })

  it('Internet coupé : ferme le canal et signale la perte ; rétabli : en rouvre un', () => {
    const t = setup()
    const first = t.opened[0]!
    first.status('SUBSCRIBED')
    t.setInternet(false)
    expect(t.removed).toEqual([first])
    expect(t.connections.at(-1)).toBe(false)
    first.emit({ channelId: C1, by: OTHER })
    expect(t.wakes).toEqual([])
    t.setInternet(true)
    expect(t.opened).toHaveLength(2)
    t.opened[1]!.emit({ channelId: C1, by: OTHER })
    expect(t.wakes).toEqual([C1])
  })

  it('Internet coupé au départ : rien n’est ouvert avant son retour', () => {
    const t = setup(false)
    expect(t.opened).toHaveLength(0)
    t.setInternet(true)
    expect(t.opened).toHaveLength(1)
  })

  it('un retour d’Internet répété n’ouvre pas deux canaux', () => {
    const t = setup()
    t.setInternet(true)
    t.setInternet(true)
    expect(t.opened).toHaveLength(1)
  })

  it('désabonnement : ferme le canal, plus de réveil, de statut ni de réouverture', () => {
    const t = setup()
    const channel = t.opened[0]!
    t.unsubscribe()
    expect(t.removed).toEqual([channel])
    channel.emit({ channelId: C1, by: OTHER })
    channel.status('CLOSED')
    expect(t.wakes).toEqual([])
    expect(t.connections).toEqual([])
    t.setInternet(false)
    t.setInternet(true)
    expect(t.opened).toHaveLength(1)
  })
})
