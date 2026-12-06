//packages/chat/tests/bridge-up.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBridgeUp, type BridgeUpDeps, type BridgeUpEvent, type BridgeUpResult } from '../src/bridge-up'
import { envelopeVolume } from '../src/volume'
import type { Envelope } from '../src/types'

const INTERVAL = 10_000
const GATHER = 1_500

const env = (id: string, sig: string | null = 'c2ln'): Envelope => ({
  v: 1,
  id,
  channelId: 'canal-1',
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
  sig,
})

const done = (items: Envelope[]): BridgeUpResult[] => items.map(() => ({ verdict: 'done' }))

function setup(options: Partial<BridgeUpDeps> = {}) {
  let enabled = true
  const listeners = new Set<() => void>()
  let receive: ((e: Envelope) => void) | null = null
  const unsubscribed = vi.fn()
  const sent: string[][] = []
  const events: BridgeUpEvent[] = []

  // Comportement par défaut : tout est enregistré. Remplaçable par test.
  const behavior = { send: async (items: Envelope[]): Promise<BridgeUpResult[]> => done(items) }

  const bridge = createBridgeUp({
    subscribe: (cb) => {
      receive = cb
      return unsubscribed
    },
    send: (items) => {
      sent.push(items.map((e) => e.id))
      return behavior.send(items)
    },
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
    interval: INTERVAL,
    maxInterval: 60_000,
    gather: GATHER,
    batchSize: 2,
    capacity: 4,
    maxAttempts: 3,
    maxChain: 3,
    onEvent: (e) => events.push(e),
    ...options,
  })

  return {
    bridge,
    behavior,
    sent,
    events,
    unsubscribed,
    receive: (e: Envelope) => receive?.(e),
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

describe('montée du pont', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("envoie les messages reçus au cycle suivant et retire ceux qui sont enregistrés", async () => {
    const t = setup()
    t.bridge.start()
    await tick()
    t.receive(env('a'))
    expect(t.sent).toEqual([]) // rien ne part avant le cycle

    await tick(GATHER)
    expect(t.sent).toEqual([['a']])
    expect(t.events).toContainEqual({
      kind: 'up_cycle',
      sent: 1,
      done: 1,
      retried: 0,
      dropped: 0,
      volume: envelopeVolume(env('a')),
      queued: 0,
    })

    await tick(INTERVAL)
    expect(t.sent).toHaveLength(1) // file vide : aucun envoi
    t.bridge.stop()
  })

  it('écarte un message sans signature et le compte', async () => {
    const t = setup()
    t.bridge.start()
    t.receive(env('a', null))
    await tick(INTERVAL)

    expect(t.events).toContainEqual({ kind: 'up_skipped', id: 'a', reason: 'unsigned' })
    expect(t.sent).toEqual([])
    t.bridge.stop()
  })

  it("un message reçu deux fois ne part qu'une fois, même après son enregistrement", async () => {
    const t = setup()
    t.bridge.start()
    t.receive(env('a'))
    t.receive(env('a'))
    await tick(INTERVAL)
    expect(t.sent).toEqual([['a']])

    t.receive(env('a')) // livré de nouveau après enregistrement
    await tick(INTERVAL)
    expect(t.sent).toHaveLength(1)
    t.bridge.stop()
  })

  it("retry : le message reste, passe en fin de file, puis est abandonné après maxAttempts", async () => {
    const t = setup()
    t.behavior.send = async (items) =>
      items.map((e) => (e.id === 'a' ? { verdict: 'retry', reason: 'NOT_FOUND' } : { verdict: 'done' }))
    t.bridge.start()
    await tick()
    t.receive(env('a'))
    await tick(INTERVAL)
    expect(t.events).toContainEqual({
      kind: 'up_cycle',
      sent: 1,
      done: 0,
      retried: 1,
      dropped: 0,
      volume: envelopeVolume(env('a')),
      queued: 1,
    })

    await tick(INTERVAL)
    await tick(INTERVAL)
    expect(t.sent).toEqual([['a'], ['a'], ['a']])
    expect(t.events).toContainEqual({ kind: 'up_dropped', id: 'a', reason: 'attempts' })

    await tick(INTERVAL * 3)
    expect(t.sent).toHaveLength(3) // abandonné : plus jamais renvoyé
    t.bridge.stop()
  })

  it('drop : refus définitif, retiré de la file avec sa cause', async () => {
    const t = setup()
    t.behavior.send = async () => [{ verdict: 'drop', reason: 'BAD_REQUEST' }]
    t.bridge.start()
    await tick()
    t.receive(env('a'))
    await tick(INTERVAL)

    expect(t.events).toContainEqual({ kind: 'up_dropped', id: 'a', reason: 'BAD_REQUEST' })
    await tick(INTERVAL * 2)
    expect(t.sent).toHaveLength(1)
    t.bridge.stop()
  })

  it("un envoi qui échoue garde tout, recule, puis reprend", async () => {
    const t = setup()
    let calls = 0
    t.behavior.send = async (items) => {
      calls += 1
      if (calls <= 2) throw new Error('hors ligne')
      return done(items)
    }
    t.bridge.start()
    await tick()
    t.receive(env('a'))
    await tick(GATHER) // premier envoi, groupé (et non INTERVAL : le recul part de cet instant)
    expect(t.events).toContainEqual({ kind: 'up_failed', reason: 'hors ligne', delay: 20_000 })

    await tick(19_999)
    expect(t.sent).toHaveLength(1)
    await tick(1)
    expect(t.sent).toHaveLength(2)
    expect(t.events).toContainEqual({ kind: 'up_failed', reason: 'hors ligne', delay: 40_000 })

    await tick(40_000)
    expect(t.sent).toEqual([['a'], ['a'], ['a']]) // réussi à la troisième
    t.bridge.stop()
  })

  it("une réponse qui n'a pas un verdict par message compte comme un échec", async () => {
    const t = setup()
    t.behavior.send = async () => []
    t.bridge.start()
    await tick()
    t.receive(env('a'))
    await tick(INTERVAL)

    expect(t.events).toContainEqual({ kind: 'up_failed', reason: 'bad_response', delay: 20_000 })
    t.bridge.stop()
  })

  it('Internet coupé : rien ne part mais la file se remplit ; rétabli : envoi immédiat', async () => {
    const t = setup()
    t.setInternet(false)
    t.bridge.start()
    t.receive(env('a'))
    await tick(INTERVAL * 3)
    expect(t.sent).toHaveLength(0)

    t.setInternet(true)
    await tick()
    expect(t.sent).toEqual([['a']])

    t.setInternet(false)
    t.receive(env('b'))
    await tick(INTERVAL * 5)
    expect(t.sent).toHaveLength(1)
    t.bridge.stop()
  })

  it("les messages partent par lots de batchSize, enchaînés tant que les lots sont pleins", async () => {
    const t = setup({ capacity: 10 })
    t.bridge.start()
    await tick()
    ;['a', 'b', 'c', 'd', 'e'].forEach((id) => t.receive(env(id)))
    await tick(INTERVAL)
    await tick(1)
    await tick(1)

    expect(t.sent).toEqual([['a', 'b'], ['c', 'd'], ['e']])
    t.bridge.stop()
  })

  it('file pleine : les plus anciens sont évincés et signalés', async () => {
    const t = setup()
    t.bridge.start()
    ;['a', 'b', 'c', 'd', 'e', 'f'].forEach((id) => t.receive(env(id)))
    expect(t.events).toContainEqual({ kind: 'up_overflow', evicted: 1 })

    await tick(INTERVAL)
    await tick()
    expect(t.sent.flat()).toEqual(['c', 'd', 'e', 'f'])
    t.bridge.stop()
  })

  it("stop : désabonne, ignore la suite et n'envoie plus rien", async () => {
    const t = setup()
    t.bridge.start()
    t.receive(env('a'))
    t.bridge.stop()
    expect(t.unsubscribed).toHaveBeenCalledTimes(1)

    t.receive(env('b'))
    await tick(INTERVAL * 3)
    expect(t.sent).toEqual([])
  })

  it("stop pendant un envoi en vol : rien n'est compté ensuite", async () => {
    const t = setup()
    let release!: (r: BridgeUpResult[]) => void
    t.behavior.send = () => new Promise((resolve) => (release = resolve))
    t.bridge.start()
    await tick()
    t.receive(env('a'))
    await tick(INTERVAL)
    expect(t.sent).toHaveLength(1)

    t.bridge.stop()
    release([{ verdict: 'done' }])
    await tick(INTERVAL * 3)
    expect(t.events.filter((e) => e.kind === 'up_cycle')).toHaveLength(0)
  })
})