//packages\chat\tests\local-host-transport.trace.test.ts
import { describe, expect, it } from 'vitest'
import { createLocalHostTransport, type HostBridge } from '../src/local-host-transport'
import type { TransportTrace } from '../src/trace'
import type { Envelope } from '../src/types'

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 20))

describe('traces du transport local de l\'hôte', () => {
  it('trace la connexion, la lecture de l\'instantané et la relecture après retard', async () => {
    const resyncs = new Set<() => void>()
    const bridge: HostBridge = {
      post: async () => true,
      onMessage: () => () => {},
      onResync: (cb) => (resyncs.add(cb), () => void resyncs.delete(cb)),
      snapshot: async () => [{ id: 'x' } as unknown as Envelope],
    }
    const transport = createLocalHostTransport(bridge, { hostUserId: 'prof' })
    const traces: TransportTrace[] = []
    transport.onTrace?.((t) => traces.push(t))

    transport.start()
    await flush()
    resyncs.forEach((cb) => cb())
    await flush()

    expect(traces).toEqual([
      { kind: 'connecting', attempt: 0 },
      { kind: 'snapshot', count: 1 },
      { kind: 'resync' },
      { kind: 'snapshot', count: 1 },
    ])
  })

  it('trace l\'échec de lecture de l\'instantané', async () => {
    const bridge: HostBridge = {
      post: async () => true,
      onMessage: () => () => {},
      onResync: () => () => {},
      snapshot: async () => {
        throw { code: 'NotRunning' }
      },
    }
    const transport = createLocalHostTransport(bridge, { hostUserId: 'prof' })
    const traces: TransportTrace[] = []
    transport.onTrace?.((t) => traces.push(t))
    transport.start()
    await flush()
    expect(traces).toContainEqual({ kind: 'fatal', reason: 'NotRunning' })
  })
})
