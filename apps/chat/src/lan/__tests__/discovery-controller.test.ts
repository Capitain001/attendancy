//apps\chat\src\lan\__tests__\discovery-controller.test.ts
import { describe, expect, it, vi } from 'vitest'
import { createDiscoveryController, DISCOVERY_IDLE, type DiscoveredRoom, type DiscoveryState } from '../discovery-controller'

const ROOM = 'salon-1'
const room = (host: string, roomId = ROOM): DiscoveredRoom => ({ host, port: 47800, name: 'Prof', room: roomId })
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// Démarrage natif factice : chaque appel à start() est piloté par le test
function setup() {
  const stops: ReturnType<typeof vi.fn>[] = []
  const starts: { resolve: () => void; reject: (e: unknown) => void; push: (rooms: DiscoveredRoom[]) => void }[] = []
  const states: DiscoveryState[] = []

  const controller = createDiscoveryController({
    roomId: ROOM,
    describe: (e) => ({ code: 'error', message: String(e) }),
    onChange: (s) => states.push(s),
    start: (onRooms) =>
      new Promise((resolve, reject) => {
        const stop = vi.fn()
        stops.push(stop)
        starts.push({ resolve: () => resolve(stop), reject, push: onRooms })
      }),
  })
  return { controller, stops, starts, states, last: () => states[states.length - 1] }
}

describe('recherche des salons', () => {
  it('démarre une seule fois et ne garde que les salons de la room', async () => {
    const { controller, starts, last } = setup()
    controller.begin()
    controller.begin()
    await flush()
    expect(starts).toHaveLength(1)
    expect(last()).toEqual({ rooms: [], running: false, problem: null })

    starts[0].resolve()
    await flush()
    expect(last().running).toBe(true)

    starts[0].push([room('10.0.0.1'), room('10.0.0.2', 'autre-room')])
    expect(last().rooms).toEqual([room('10.0.0.1')])
  })

  it('garde une liste arrivée avant que le démarrage ne soit terminé', async () => {
    const { controller, starts, last } = setup()
    controller.begin()
    await flush()
    starts[0].push([room('10.0.0.1')])
    starts[0].resolve()
    await flush()
    expect(last()).toEqual({ rooms: [room('10.0.0.1')], running: true, problem: null })
  })

  it("end arrête l'écoute une fois, vide la liste et ignore les listes tardives", async () => {
    const { controller, starts, stops, last } = setup()
    controller.begin()
    await flush()
    starts[0].resolve()
    await flush()
    starts[0].push([room('10.0.0.1')])

    controller.end()
    controller.end()
    await flush()
    expect(stops[0]).toHaveBeenCalledTimes(1)
    expect(last()).toEqual(DISCOVERY_IDLE)

    starts[0].push([room('10.0.0.9')])
    expect(last()).toEqual(DISCOVERY_IDLE)
  })

  it('commencer, arrêter puis recommencer pendant le démarrage ne coupe pas la nouvelle écoute', async () => {
    const { controller, starts, stops, last } = setup()
    controller.begin()
    await flush()
    controller.end()
    controller.begin()
    starts[0].resolve()
    await flush()

    expect(starts).toHaveLength(1)
    expect(stops[0]).not.toHaveBeenCalled()
    starts[0].push([room('10.0.0.1')])
    expect(last()).toEqual({ rooms: [room('10.0.0.1')], running: true, problem: null })
  })

  it("arrêter pendant le démarrage arrête l'écoute dès qu'elle est prête", async () => {
    const { controller, starts, stops, last } = setup()
    controller.begin()
    await flush()
    controller.end()
    starts[0].resolve()
    await flush()
    expect(stops[0]).toHaveBeenCalledTimes(1)
    expect(last()).toEqual(DISCOVERY_IDLE)
  })

  it('un échec est rapporté, et begin réessaie', async () => {
    const { controller, starts, last } = setup()
    controller.begin()
    await flush()
    starts[0].reject({ code: 'DiscoverUnavailable' })
    await flush()
    expect(last()).toMatchObject({ running: false, rooms: [], problem: { code: 'error' } })

    controller.begin()
    await flush()
    expect(starts).toHaveLength(2)
    starts[1].resolve()
    await flush()
    expect(last()).toEqual({ rooms: [], running: true, problem: null })
  })

  it('recommencer après un arrêt complet relance une écoute neuve', async () => {
    const { controller, starts, stops } = setup()
    controller.begin()
    await flush()
    starts[0].resolve()
    await flush()
    controller.end()
    await flush()
    controller.begin()
    await flush()
    expect(starts).toHaveLength(2)
    expect(stops[0]).toHaveBeenCalledTimes(1)
  })
})
