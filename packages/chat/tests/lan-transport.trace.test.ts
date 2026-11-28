//packages\chat\tests\lan-transport.trace.test.ts
import { describe, expect, it } from 'vitest'
import { createLanTransport, type WebSocketCtor } from '../src/lan-transport'
import type { TransportTrace } from '../src/trace'

// Socket scriptée : le test joue le rôle du relais
class FakeSocket {
  static all: FakeSocket[] = []
  onopen: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { data: unknown }) => void) | null = null
  onclose: ((ev: unknown) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  constructor(public url: string) {
    FakeSocket.all.push(this)
  }
  send() {}
  close() {
    this.onclose?.({})
  }
  frame(f: object) {
    this.onmessage?.({ data: JSON.stringify(f) })
  }
}

const wait = (delay: number) => new Promise<void>((resolve) => setTimeout(resolve, delay))

describe('traces du transport LAN', () => {
  it('raconte connexion, bienvenue, refus, coupure, reconnexion et refus définitif', async () => {
    FakeSocket.all = []
    const transport = createLanTransport({
      url: 'ws://192.168.1.20:47800',
      token: 't',
      userId: 'a',
      channels: ['c'],
      WebSocketImpl: FakeSocket as unknown as WebSocketCtor,
      backoff: { minMs: 5, maxMs: 5 },
    })
    const traces: TransportTrace[] = []
    transport.onTrace?.((t) => traces.push(t))

    transport.start()
    const first = FakeSocket.all[0]!
    first.onopen?.({})
    first.frame({ t: 'welcome', backlog: [{}, {}], peers: 3, omitted: 1 })
    first.frame({ t: 'reject', id: 'm1', reason: 'not_member' })
    first.onclose?.({})
    await wait(30)

    const second = FakeSocket.all[1]!
    second.onopen?.({})
    second.frame({ t: 'reject', reason: 'bad_token' })
    transport.stop()

    expect(traces).toEqual([
      { kind: 'connecting', attempt: 0 },
      { kind: 'welcome', backlog: 2, omitted: 1, peers: 3 },
      { kind: 'reject', reason: 'not_member', id: 'm1', retryAfter: null },
      { kind: 'dropped', cause: 'closed' },
      { kind: 'reconnect', attempt: 1, delay: 5 },
      { kind: 'connecting', attempt: 1 },
      { kind: 'reject', reason: 'bad_token', id: null, retryAfter: null },
      { kind: 'fatal', reason: 'bad_token' },
      { kind: 'dropped', cause: 'closed' },
    ])
  })

  it('signale l\'absence de WebSocket comme un refus définitif', () => {
    const transport = createLanTransport({
      url: 'ws://192.168.1.20:47800',
      token: 't',
      userId: 'a',
      channels: ['c'],
      WebSocketImpl: undefined,
    })
    // Sans WebSocket global ni injecté (environnement de test sans navigateur), la cause est tracée
    const traces: TransportTrace[] = []
    transport.onTrace?.((t) => traces.push(t))
    transport.start()
    if (typeof (globalThis as { WebSocket?: unknown }).WebSocket === 'undefined') {
      expect(traces).toContainEqual({ kind: 'fatal', reason: 'unsupported' })
    }
    transport.stop()
  })
})
