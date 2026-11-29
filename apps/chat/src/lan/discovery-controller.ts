//apps\chat\src\lan\discovery-controller.ts
// Recherche des salons du réseau : la logique de démarrage et d'arrêt de l'écoute native,
// indépendante de Tauri (le démarrage est injecté) pour être testée. Sans cela, enchaîner
// vite « commencer, arrêter, commencer » (page quittée puis rouverte) pourrait laisser
// l'ancien démarrage arrêter l'écoute du nouveau : il n'y a qu'une écoute native.

export type DiscoveredRoom = { host: string; port: number; name: string; room: string }
export type DiscoveryProblem = { code: string; message: string }

export type DiscoveryState = {
  rooms: DiscoveredRoom[]
  // L'écoute native tourne (faux pendant son démarrage, ou après un échec)
  running: boolean
  problem: DiscoveryProblem | null
}

export const DISCOVERY_IDLE: DiscoveryState = { rooms: [], running: false, problem: null }

type Deps = {
  // Démarre l'écoute native ; rend la fonction qui l'arrête
  start: (onRooms: (rooms: DiscoveredRoom[]) => void) => Promise<() => void>
  // Seuls les salons de cette room sont gardés : les autres versions ou usages sont ignorés
  roomId: string
  describe: (error: unknown) => DiscoveryProblem
  onChange: (state: DiscoveryState) => void
}

export function createDiscoveryController(deps: Deps) {
  // Ce que l'interface veut, et ce qui tourne : reconcile() les rapproche, un à la fois
  let wanted = false
  let stop: (() => void) | null = null
  // Chaque écoute a sa génération : une liste arrivée d'une écoute arrêtée est ignorée
  let generation = 0
  let state = DISCOVERY_IDLE
  let working: Promise<void> = Promise.resolve()

  const publish = (next: DiscoveryState) => {
    state = next
    deps.onChange(state)
  }

  async function reconcile() {
    if (wanted && !stop) {
      const mine = ++generation
      publish({ rooms: [], running: false, problem: null })
      try {
        // Les listes peuvent arriver avant que start() ne rende la main : on les prend déjà
        const off = await deps.start((rooms) => {
          if (generation === mine && wanted) {
            publish({ ...state, rooms: rooms.filter((r) => r.room === deps.roomId) })
          }
        })
        stop = off
        publish({ ...state, running: true })
      } catch (e) {
        publish({ rooms: [], running: false, problem: deps.describe(e) })
      }
    } else if (!wanted && stop) {
      generation++
      const off = stop
      stop = null
      try {
        off()
      } catch {
        /* déjà arrêtée */
      }
      publish(DISCOVERY_IDLE)
    }
  }

  // Un seul rapprochement à la fois, dans l'ordre des demandes
  const sync = () => {
    working = working.then(reconcile)
  }

  return {
    // Idempotent. Après un échec, rappeler begin() réessaie.
    begin() {
      wanted = true
      sync()
    },
    end() {
      wanted = false
      sync()
    },
    getState: () => state,
  }
}
