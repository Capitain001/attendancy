import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBridgeUp, type BridgeUpEvent } from '../src/bridge-up'
import type { Envelope } from '../src/types'

const INTERVAL = 10_000

const env = (id: string, sig: string | null = 'c2ln'): Envelope => ({
  v: 1,
  id,
  channelId: 'canal-1',
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
  sig,
})

function setup() {
  const sent: string[][] = []
  const events: BridgeUpEvent[] = []
  const bridge = createBridgeUp({
    subscribe: () => () => {},
    send: async (items) => {
      sent.push(items.map((e) => e.id))
      return items.map(() => ({ verdict: 'done' as const }))
    },
    internet: { enabled: () => true, subscribe: () => () => {} },
    interval: INTERVAL,
    onEvent: (e) => events.push(e),
  })
  return { bridge, sent, events }
}

const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  for (let i = 0; i < 25; i++) await Promise.resolve()
}

describe('montée du pont : add (rattrapage)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('les messages ajoutés partent comme ceux reçus, sauf les non signés et les doublons', async () => {
    const t = setup()
    t.bridge.start()
    await tick()

    t.bridge.add([env('a'), env('b', null), env('a'), env('c')])
    await tick(INTERVAL)

    expect(t.sent).toEqual([['a', 'c']])
    expect(t.events).toContainEqual({ kind: 'up_skipped', id: 'b', reason: 'unsigned' })
    t.bridge.stop()
  })

  it("sans effet tant que le pont n'est pas démarré, ou une fois arrêté", async () => {
    const t = setup()
    t.bridge.add([env('a')])
    t.bridge.start()
    await tick(INTERVAL * 2)
    expect(t.sent).toEqual([])

    t.bridge.stop()
    t.bridge.add([env('b')])
    await tick(INTERVAL * 2)
    expect(t.sent).toEqual([])
  })
})
