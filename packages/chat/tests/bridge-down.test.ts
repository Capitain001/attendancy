//packages/chat/tests/bridge-down.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeDown,
  type BridgeDownDeps,
  type BridgeEvent,
  type BridgeOutcome,
  type BridgeRequest,
} from '../src/bridge-down'
import type { Envelope } from '../src/types'

const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const C3 = '33333333-3333-4333-8333-333333333333'
const INTERVAL = 10_000

const env = (id: string, channelId = C1): Envelope => ({
  v: 1,
  id,
  channelId,
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
})

// Le curseur du test est un entier
type Cursor = number
const page = (items: Envelope[], next: Cursor, more = false) => ({ items, next, more })

function setup(options: Omit<Partial<BridgeDownDeps<Cursor>>, 'channels'> & { channels?: string[] } = {}) {
  const { channels, ...rest } = options
  let enabled = true
  const listeners = new Set<() => void>()
  const requests: BridgeRequest<Cursor>[][] = []
  const events: BridgeEvent[] = []
  const posted: string[] = []

  // Comportement par défaut : canaux vides, tout insertion est nouvelle. Remplaçable par test.
  const behavior = {
    fetch: async (reqs: BridgeRequest<Cursor>[]): Promise<BridgeOutcome<Cursor>[]> =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) })),
    post: async (e: Envelope): Promise<boolean> => {
      posted.push(e.id)
      return true
    },
  }

  let channelIds = channels ?? [C1]
  const bridge = createBridgeDown<Cursor>({
    channels: () => channelIds,
    fetch: (reqs) => {
      requests.push(reqs)
      return behavior.fetch(reqs)
    },
    post: (e) => behavior.post(e),
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
    interval: INTERVAL,
    maxInterval: 60_000,
    batchSize: 2,
    maxChain: 3,
    onEvent: (e) => events.push(e),
    ...rest,
  })

  return {
    bridge,
    behavior,
    requests,
    events,
    posted,
    setChannels: (ids: string[]) => {
      channelIds = ids
    },
    setInternet: (on: boolean) => {
      enabled = on
      listeners.forEach((cb) => cb())
    },
  }
}

// Laisse les promesses en cours se résoudre, puis avance l'horloge simulée
const flush = async () => {
  for (let i = 0; i < 25; i++) await Promise.resolve()
}
const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

describe('descente du pont', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("lit chaque canal sans curseur d'abord, puis avec le curseur rendu", async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], (r.cursor ?? 0) + 1) }))

    t.bridge.start()
    await tick()
    expect(t.requests).toEqual([[{ channelId: C1, cursor: undefined }]])

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C1, cursor: 1 }])

    await tick(INTERVAL)
    expect(t.requests[2]).toEqual([{ channelId: C1, cursor: 2 }])
    t.bridge.stop()
  })

  it('insère les messages dans le relais et compte nouveaux et déjà connus', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env('a'), env('b'), env('c')], 3) }))
    t.behavior.post = async (e) => {
      t.posted.push(e.id)
      return e.id !== 'b' // b est déjà connu du relais
    }

    t.bridge.start()
    await tick()

    expect(t.posted).toEqual(['a', 'b', 'c'])
    expect(t.events).toContainEqual({ kind: 'cycle', channels: 1, fetched: 3, posted: 2, known: 1, skipped: 0 })
    t.bridge.stop()
  })

  it('un message refusé pour son contenu est sauté et le curseur avance', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env('a'), env('b'), env('c')], 5) }))
    t.behavior.post = async (e) => {
      t.posted.push(e.id)
      if (e.id === 'b') throw { code: 'bad_content' }
      return true
    }

    t.bridge.start()
    await tick()
    expect(t.posted).toEqual(['a', 'b', 'c'])
    expect(t.events).toContainEqual({ kind: 'cycle', channels: 1, fetched: 3, posted: 2, known: 0, skipped: 1 })

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C1, cursor: 5 }])
    t.bridge.stop()
  })

  it('un refus inconnu garde le curseur du canal et laisse les autres canaux avancer', async () => {
    const t = setup({ channels: [C1, C2] })
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) =>
        r.channelId === C1
          ? { channelId: C1, page: page([env('a'), env('b'), env('c')], 5) }
          : { channelId: C2, page: page([env('d', C2)], 7) },
      )
    t.behavior.post = async (e) => {
      t.posted.push(e.id)
      if (e.id === 'b') throw new Error('boom')
      return true
    }

    t.bridge.start()
    await tick()
    expect(t.posted).toEqual(['a', 'b', 'd']) // c n'est pas tenté : la page de C1 est abandonnée
    expect(t.events).toContainEqual({ kind: 'channel_failed', channelId: C1, reason: 'boom' })

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([
      { channelId: C1, cursor: undefined }, // curseur gardé : C1 est relu depuis le début
      { channelId: C2, cursor: 7 }, // C2 a avancé
    ])
    t.bridge.stop()
  })

  it("un canal refusé par le serveur (not_member) n'est plus demandé", async () => {
    const t = setup({ channels: [C1, C2] })
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) =>
        r.channelId === C1 ? { channelId: C1, error: 'not_member' } : { channelId: C2, page: page([], 1) },
      )

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'channel_parked', channelId: C1 })

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C2, cursor: 1 }])
    t.bridge.stop()
  })

  it("un canal refusé par le relais (not_member) n'est plus demandé", async () => {
    const t = setup({ channels: [C1, C2] })
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env(`m-${r.channelId}`, r.channelId)], 1) }))
    t.behavior.post = async (e) => {
      if (e.channelId === C1) throw { code: 'not_member' }
      t.posted.push(e.id)
      return true
    }

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'channel_parked', channelId: C1 })

    await tick(INTERVAL)
    expect(t.requests[1]!.map((r) => r.channelId)).toEqual([C2])
    t.bridge.stop()
  })

  it("relais fermé (NotRunning) : le pont s'arrête", async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env('a')], 1) }))
    t.behavior.post = async () => {
      throw { code: 'NotRunning' }
    }

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'stopped', reason: 'not_running' })

    await tick(INTERVAL * 10)
    expect(t.requests).toHaveLength(1)
  })

  it('page pleine : relit tout de suite, dans la limite de maxChain', async () => {
    const t = setup()
    let calls = 0
    t.behavior.fetch = async (reqs) => {
      calls += 1
      return reqs.map((r) => ({ channelId: r.channelId, page: page([], 1, calls <= 4) }))
    }

    t.bridge.start()
    for (let i = 0; i < 10; i++) await tick(1)
    // Une lecture, puis maxChain (3) lectures immédiates : on attend ensuite l'intervalle
    expect(t.requests).toHaveLength(4)

    await tick(INTERVAL)
    expect(t.requests).toHaveLength(5)
    t.bridge.stop()
  })

  it('échec de lecture : recul, puis reprise au rythme normal', async () => {
    const t = setup()
    let calls = 0
    t.behavior.fetch = async (reqs) => {
      calls += 1
      if (calls <= 2) throw new Error('hors ligne')
      return reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) }))
    }

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'fetch_failed', reason: 'hors ligne', delay: 20_000 })

    await tick(19_999)
    expect(t.requests).toHaveLength(1)
    await tick(1)
    expect(t.requests).toHaveLength(2)
    expect(t.events).toContainEqual({ kind: 'fetch_failed', reason: 'hors ligne', delay: 40_000 })

    await tick(40_000)
    expect(t.requests).toHaveLength(3) // réussie

    await tick(INTERVAL) // retour au rythme normal
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('Internet coupé : aucune lecture ; rétabli : lecture immédiate', async () => {
    const t = setup()
    t.setInternet(false)

    t.bridge.start()
    await tick(INTERVAL * 3)
    expect(t.requests).toHaveLength(0)

    t.setInternet(true)
    await tick()
    expect(t.requests).toHaveLength(1)

    t.setInternet(false)
    await tick(INTERVAL * 5)
    expect(t.requests).toHaveLength(1)
    t.bridge.stop()
  })

  it("stop pendant une lecture en vol : rien n'est inséré ensuite", async () => {
    const t = setup()
    let release!: (outcomes: BridgeOutcome<Cursor>[]) => void
    t.behavior.fetch = () => new Promise((resolve) => (release = resolve))

    t.bridge.start()
    await tick()
    expect(t.requests).toHaveLength(1)

    t.bridge.stop()
    release([{ channelId: C1, page: page([env('a')], 1) }])
    await tick(INTERVAL * 3)

    expect(t.posted).toEqual([])
    expect(t.requests).toHaveLength(1)
  })

  it('les canaux sont lus par lots de batchSize', async () => {
    const t = setup({ channels: [C1, C2, C3] })

    t.bridge.start()
    await tick()

    expect(t.requests).toHaveLength(2)
    expect(t.requests[0]!.map((r) => r.channelId)).toEqual([C1, C2])
    expect(t.requests[1]!.map((r) => r.channelId)).toEqual([C3])
    t.bridge.stop()
  })

  it("un nouveau start repart de l'historique initial", async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], 5) }))

    t.bridge.start()
    await tick()
    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C1, cursor: 5 }])

    t.bridge.stop()
    t.bridge.start()
    await tick()
    expect(t.requests[2]).toEqual([{ channelId: C1, cursor: undefined }])
    t.bridge.stop()
  })
})
