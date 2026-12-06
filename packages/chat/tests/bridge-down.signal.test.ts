import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeDown,
  type BridgeOutcome,
  type BridgeRequest,
  type BridgeSignal,
} from '../src/bridge-down'
import type { Envelope } from '../src/types'

const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const INTERVAL = 10_000
const SAFETY = 45_000
const COALESCE = 500
const GAP = 3_000

type Cursor = number
const page = (items: Envelope[], next: Cursor, more = false) => ({ items, next, more })

const ok = async (reqs: BridgeRequest<Cursor>[]): Promise<BridgeOutcome<Cursor>[]> =>
  reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) }))

function setup() {
  let enabled = true
  const listeners = new Set<() => void>()
  const requests: BridgeRequest<Cursor>[][] = []
  const unsubscribed = vi.fn()
  let onWake: (channelId: string) => void = () => {}
  let onConnection: (connected: boolean) => void = () => {}
  const behavior = { fetch: ok }

  const signal: BridgeSignal = {
    subscribe: (wake, connection) => {
      onWake = wake
      onConnection = connection
      return unsubscribed
    },
  }

  const bridge = createBridgeDown<Cursor>({
    channels: () => [C1, C2],
    fetch: (reqs) => {
      requests.push(reqs)
      return behavior.fetch(reqs)
    },
    post: async () => true,
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
    signal,
    interval: INTERVAL,
    maxInterval: 60_000,
    safety: SAFETY,
    coalesce: COALESCE,
    gap: GAP,
  })

  return {
    bridge,
    behavior,
    requests,
    unsubscribed,
    wake: (channelId: string) => onWake(channelId),
    connect: (on: boolean) => onConnection(on),
    setInternet: (on: boolean) => {
      enabled = on
      listeners.forEach((cb) => cb())
    },
  }
}

const flush = async () => {
  for (let i = 0; i < 25; i++) await Promise.resolve()
}
const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

async function ready(t: ReturnType<typeof setup>) {
  t.bridge.start()
  await tick()
  t.connect(true)
  await tick()
  expect(t.requests).toHaveLength(2)
}

describe('descente du pont : signal', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('signal connecté : lecture complète immédiate, puis filet de sécurité espacé de safety', async () => {
    const t = setup()
    await ready(t)
    await tick(INTERVAL)
    expect(t.requests).toHaveLength(2)
    await tick(SAFETY - INTERVAL - 1)
    expect(t.requests).toHaveLength(2)
    await tick(1)
    expect(t.requests).toHaveLength(3)
    t.bridge.stop()
  })

  it('signal reçu : seul le canal concerné est relu, après coalesce, avec son curseur', async () => {
    const t = setup()
    await ready(t)
    t.wake(C1)
    await tick(COALESCE - 1)
    expect(t.requests).toHaveLength(2)
    await tick(1)
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2]).toEqual([{ channelId: C1, cursor: 1 }])
    t.bridge.stop()
  })

  it('une rafale de signaux est regroupée en une lecture, sans repousser la fenêtre', async () => {
    const t = setup()
    await ready(t)
    t.wake(C1)
    await tick(200)
    t.wake(C2)
    t.wake(C1)
    await tick(COALESCE - 200)
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2]).toEqual([
      { channelId: C1, cursor: 1 },
      { channelId: C2, cursor: 1 },
    ])
    t.bridge.stop()
  })

  it('deux lectures ciblées sont espacées d’au moins gap', async () => {
    const t = setup()
    await ready(t)
    t.wake(C1)
    await tick(COALESCE)
    expect(t.requests).toHaveLength(3)
    t.wake(C1)
    await tick(GAP - 1)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('un signal reçu pendant une lecture en vol n’est pas perdu : relu juste après', async () => {
    const t = setup()
    await ready(t)
    let release!: (outcomes: BridgeOutcome<Cursor>[]) => void
    t.behavior.fetch = () => new Promise((resolve) => (release = resolve))
    t.wake(C1)
    await tick(COALESCE)
    expect(t.requests).toHaveLength(3)
    t.wake(C1)
    t.behavior.fetch = ok
    release([{ channelId: C1, page: page([], 2) }])
    await tick()
    expect(t.requests).toHaveLength(3)
    await tick(GAP - 1)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    expect(t.requests[3]).toEqual([{ channelId: C1, cursor: 2 }])
    t.bridge.stop()
  })

  it('signal coupé : retour au rythme normal ; reconnecté : lecture complète immédiate', async () => {
    const t = setup()
    await ready(t)
    t.connect(false)
    await tick(INTERVAL - 1)
    expect(t.requests).toHaveLength(2)
    await tick(1)
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2]!.map((r) => r.channelId)).toEqual([C1, C2])
    t.connect(true)
    await tick()
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('un signal avant le premier cycle complet ne provoque aucune lecture en plus', async () => {
    const t = setup()
    t.bridge.start()
    t.wake(C1)
    await tick()
    expect(t.requests).toHaveLength(1)
    expect(t.requests[0]!.map((r) => r.channelId)).toEqual([C1, C2])
    await tick(COALESCE * 2)
    expect(t.requests).toHaveLength(1)
    t.bridge.stop()
  })

  it('un canal écarté ou inconnu de l’hôte : signal ignoré', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) =>
        r.channelId === C1 ? { channelId: C1, error: 'not_member' } : { channelId: C2, page: page([], 1) },
      )
    await ready(t)
    t.wake(C1)
    t.wake('inconnu')
    await tick(COALESCE * 4)
    expect(t.requests).toHaveLength(2)
    t.bridge.stop()
  })

  it('après une erreur serveur, le délai croissant l’emporte sur un signal arrivé pendant la lecture', async () => {
    const t = setup()
    await ready(t)
    let fail!: (e: Error) => void
    t.behavior.fetch = () => new Promise((_, reject) => (fail = reject))
    t.wake(C1)
    await tick(COALESCE)
    expect(t.requests).toHaveLength(3)
    t.wake(C1)
    t.behavior.fetch = ok
    fail(new Error('hors ligne'))
    await tick()
    await tick(19_999)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    expect(t.requests[3]!.map((r) => r.channelId)).toEqual([C1, C2])
    t.bridge.stop()
  })

  it('une perte du signal ne raccourcit pas le délai croissant après une erreur serveur', async () => {
    const t = setup()
    await ready(t)
    let fail!: (e: Error) => void
    t.behavior.fetch = () => new Promise((_, reject) => (fail = reject))
    t.wake(C1)
    await tick(COALESCE)
    t.behavior.fetch = ok
    fail(new Error('hors ligne'))
    await tick()

    t.connect(false)
    await tick(19_999)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    expect(t.requests[3]!.map((r) => r.channelId)).toEqual([C1, C2])
    t.bridge.stop()
  })

  it('Internet coupé : un signal ne lit rien ; rétabli : lecture complète immédiate', async () => {
    const t = setup()
    await ready(t)
    t.setInternet(false)
    t.wake(C1)
    await tick(COALESCE * 10)
    expect(t.requests).toHaveLength(2)
    t.setInternet(true)
    await tick()
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2]!.map((r) => r.channelId)).toEqual([C1, C2])
    t.bridge.stop()
  })

  it('stop : le signal est désabonné', async () => {
    const t = setup()
    t.bridge.start()
    await tick()
    t.bridge.stop()
    expect(t.unsubscribed).toHaveBeenCalledTimes(1)
  })
})
