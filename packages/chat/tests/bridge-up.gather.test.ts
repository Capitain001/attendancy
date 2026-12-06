//packages/chat/tests/bridge-up.gather.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBridgeUp, type BridgeUpEvent, type BridgeUpResult } from '../src/bridge-up'
import type { Envelope } from '../src/types'

// Déclenchement de la montée : un message reçu part dans `gather`, sans attendre l'intervalle.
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

function setup() {
  let enabled = true
  const listeners = new Set<() => void>()
  let receive: ((e: Envelope) => void) | null = null
  const sent: string[][] = []
  const events: BridgeUpEvent[] = []
  const behavior = { send: async (items: Envelope[]): Promise<BridgeUpResult[]> => done(items) }

  const bridge = createBridgeUp({
    subscribe: (cb) => {
      receive = cb
      return () => {}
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
    onEvent: (e) => events.push(e),
  })

  return {
    bridge,
    behavior,
    sent,
    events,
    receive: (e: Envelope) => receive?.(e),
    setInternet: (on: boolean) => {
      enabled = on
      listeners.forEach((cb) => cb())
    },
  }
}

const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  for (let i = 0; i < 25; i++) await Promise.resolve()
}

describe('montée du pont : déclenchement par l’arrivée', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("un message reçu part au bout de `gather`, groupé avec ceux arrivés entre-temps", async () => {
    const t = setup()
    t.bridge.start()
    await tick()

    t.receive(env('a'))
    await tick(1_000)
    t.receive(env('b'))
    await tick(GATHER - 1_000 - 1)
    expect(t.sent).toEqual([])

    await tick(1)
    expect(t.sent).toEqual([['a', 'b']])
    t.bridge.stop()
  })

  it("la fenêtre n'est pas repoussée par un trafic continu", async () => {
    const t = setup()
    t.bridge.start()
    await tick()

    t.receive(env('a'))
    for (const id of ['x0', 'x1', 'x2', 'x3']) {
      await tick(300)
      t.receive(env(id))
    }
    await tick(300) // 1 500 ms depuis le premier message
    expect(t.sent[0]).toEqual(['a', 'x0', 'x1', 'x2', 'x3'])
    t.bridge.stop()
  })

  it("avance un minuteur d'intervalle plus lointain", async () => {
    const t = setup()
    t.bridge.start()
    await tick() // file vide : prochain passage dans INTERVAL

    await tick(3_000)
    t.receive(env('a'))
    await tick(GATHER - 1)
    expect(t.sent).toEqual([])
    await tick(1)
    expect(t.sent).toEqual([['a']]) // bien avant l'instant 10 000
    t.bridge.stop()
  })

  it("ne recule pas un minuteur déjà plus proche que `gather`", async () => {
    const t = setup()
    t.bridge.start()
    await tick()

    await tick(INTERVAL - 500)
    t.receive(env('a')) // gather viserait 11 000, le minuteur est à 10 000
    await tick(500)
    expect(t.sent).toEqual([['a']])
    t.bridge.stop()
  })

  it("un message écarté (non signé) ne déclenche aucun envoi", async () => {
    const t = setup()
    t.bridge.start()
    await tick()

    t.receive(env('a', null))
    await tick(GATHER * 2)
    expect(t.events).toContainEqual({ kind: 'up_skipped', id: 'a', reason: 'unsigned' })
    expect(t.sent).toEqual([])
    t.bridge.stop()
  })

  it("un message arrivé pendant un envoi part dans `gather` après sa fin, pas dans `interval`", async () => {
    const t = setup()
    let release!: (r: BridgeUpResult[]) => void
    t.behavior.send = (items) => {
      if (items[0]!.id === 'a') return new Promise((resolve) => (release = resolve))
      return Promise.resolve(done(items))
    }
    t.bridge.start()
    await tick()

    t.receive(env('a'))
    await tick(GATHER)
    expect(t.sent).toEqual([['a']]) // en vol

    t.receive(env('b'))
    release([{ verdict: 'done' }])
    await tick()
    expect(t.sent).toHaveLength(1)

    await tick(GATHER - 1)
    expect(t.sent).toHaveLength(1)
    await tick(1)
    expect(t.sent).toEqual([['a'], ['b']])
    t.bridge.stop()
  })

  it("le délai croissant après échec reste prioritaire sur le groupage", async () => {
    const t = setup()
    let calls = 0
    t.behavior.send = async (items) => {
      calls += 1
      if (calls === 1) throw new Error('hors ligne')
      return done(items)
    }
    t.bridge.start()
    await tick()

    t.receive(env('a'))
    await tick(GATHER)
    expect(t.events).toContainEqual({ kind: 'up_failed', reason: 'hors ligne', delay: 20_000 })

    t.receive(env('b')) // pendant le recul : rien n'est raccourci
    await tick(19_999)
    expect(t.sent).toHaveLength(1)
    await tick(1)
    expect(t.sent[1]).toEqual(['a', 'b'])
    t.bridge.stop()
  })

  it("un message à réessayer (retry) ne boucle pas au rythme du groupage", async () => {
    const t = setup()
    t.behavior.send = async () => [{ verdict: 'retry', reason: 'PARENT_MISSING' }]
    t.bridge.start()
    await tick()

    t.receive(env('a'))
    await tick(GATHER)
    expect(t.sent).toHaveLength(1)

    await tick(INTERVAL - 1)
    expect(t.sent).toHaveLength(1) // le réessai attend l'intervalle normal
    await tick(1)
    expect(t.sent).toHaveLength(2)
    t.bridge.stop()
  })

  it("Internet coupé : l'arrivée n'arme aucun envoi ; rétabli : envoi immédiat", async () => {
    const t = setup()
    t.setInternet(false)
    t.bridge.start()
    await tick()

    t.receive(env('a'))
    await tick(INTERVAL * 2)
    expect(t.sent).toEqual([])

    t.setInternet(true)
    await tick()
    expect(t.sent).toEqual([['a']])
    t.bridge.stop()
  })
})