import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeDown,
  type BridgeOutcome,
  type BridgeRequest,
  type BridgeSignal,
} from '../src/bridge-down'
import type { Envelope } from '../src/types'

// Le délai croissant après échec reste prioritaire sur le signal temps réel : sa perte (signalée à
// chaque tentative de reconnexion pendant une panne) ne doit pas ramener la reprise à `interval`.
const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const INTERVAL = 10_000
const SAFETY = 45_000
const COALESCE = 500
const GAP = 3_000

type Cursor = number
const page = (items: Envelope[], next: Cursor) => ({ items, next, more: false })

const ok = async (reqs: BridgeRequest<Cursor>[]): Promise<BridgeOutcome<Cursor>[]> =>
  reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) }))
const offline = async (): Promise<BridgeOutcome<Cursor>[]> => {
  throw new Error('hors ligne')
}

function setup() {
  const requests: BridgeRequest<Cursor>[][] = []
  let onWake: (channelId: string) => void = () => {}
  let onConnection: (connected: boolean) => void = () => {}
  const behavior = { fetch: ok }

  const signal: BridgeSignal = {
    subscribe: (wake, connection) => {
      onWake = wake
      onConnection = connection
      return () => {}
    },
  }

  const bridge = createBridgeDown<Cursor>({
    channels: () => [C1, C2],
    fetch: (reqs) => {
      requests.push(reqs)
      return behavior.fetch(reqs)
    },
    post: async () => true,
    internet: { enabled: () => true, subscribe: () => () => {} },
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
    wake: (channelId: string) => onWake(channelId),
    connect: (on: boolean) => onConnection(on),
  }
}

const flush = async () => {
  for (let i = 0; i < 25; i++) await Promise.resolve()
}
const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

async function failing(t: ReturnType<typeof setup>) {
  t.bridge.start()
  await tick()
  t.connect(true)
  await tick()
  expect(t.requests).toHaveLength(2)

  t.behavior.fetch = offline
  t.wake(C1)
  await tick(COALESCE)
  expect(t.requests).toHaveLength(3)
}

describe('descente du pont : recul après échec et perte du signal', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('la perte du signal pendant un recul ne raccourcit pas le délai croissant', async () => {
    const t = setup()
    await failing(t)

    t.connect(false)
    await tick(19_999)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('des pertes de signal répétées pendant la panne ne plafonnent pas le recul', async () => {
    const t = setup()
    await failing(t)

    t.connect(false)
    await tick(5_000)
    t.connect(false)
    await tick(5_000)
    t.connect(false)
    await tick(9_999)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)

    t.connect(false)
    await tick(39_999)
    expect(t.requests).toHaveLength(4)
    await tick(1)
    expect(t.requests).toHaveLength(5)
    t.bridge.stop()
  })

  it('après la reprise, la perte du signal ramène de nouveau au rythme normal', async () => {
    const t = setup()
    await failing(t)

    t.behavior.fetch = ok
    await tick(20_000)
    expect(t.requests).toHaveLength(4)

    t.connect(false)
    await tick(INTERVAL - 1)
    expect(t.requests).toHaveLength(4)
    await tick(1)
    expect(t.requests).toHaveLength(5)
    t.bridge.stop()
  })
})
