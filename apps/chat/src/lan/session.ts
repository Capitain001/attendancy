//apps\chat\src\lan\session.ts
import { isTauri } from '@tauri-apps/api/core'
import WebSocket from '@tauri-apps/plugin-websocket'
import {
  createLanRoom,
  createLanTransport,
  createLocalHostTransport,
  createTauriWebSocketCtor,
  parseLanAddress,
  type LanRoom,
} from '@attendancy/chat'
import { startDiscovery } from '../native/discovery'
import { tauriHostBridge, tauriHostPeers, tauriHostStart, tauriHub } from '../native/host'
import { tauriPlatformCapabilities } from '../native/platform-capabilities'
import { ROOM_ID, ROOM_PORT, ROOM_SESSION_ID, ROOM_TOKEN } from './constants'
import { createDiscoveryController, DISCOVERY_IDLE, type DiscoveryState } from './discovery-controller'
import { NO_LAN_CAPABILITIES, resolveLanCapabilities, type LanCapabilities } from './lan-capabilities'
import { storeLastAddress, type LanIdentity } from './local-prefs'

// Session LAN de l'app : un store hors React, de la durée de l'application. Quitter la page
// /lan ne ferme rien : le salon continue de recevoir et son journal de se remplir, et le
// relais de l'hôte reste ouvert. Les composants lisent via useLanSession / useRoomState.

export type LanRole = 'host' | 'guest'
export type LanProblem = { code: string; message: string }

export type LanSessionState = {
  // idle : rien d'ouvert ; starting : ouverture en cours ; active : salon ouvert ou rejoint
  phase: 'idle' | 'starting' | 'active'
  role: LanRole | null
  room: LanRoom | null
  problem: LanProblem | null
  // Hôte : où les autres doivent se connecter (la meilleure adresse d'abord) et combien le sont
  hosting: { addresses: string[]; port: number; peers: number | null } | null
  // Invité : adresse rejointe
  target: string | null
  // Un relais ouvert depuis /local occupe le seul relais de l'app
  foreignRelay: boolean
  // Salons trouvés sur le réseau (balise UDP) : seulement quand rien n'est ouvert
  discovery: DiscoveryState
  // Ce que la plateforme permet (héberger, rechercher), lu auprès de la couche native
  capabilities: LanCapabilities
}

const IDLE: LanSessionState = {
  phase: 'idle',
  role: null,
  room: null,
  problem: null,
  hosting: null,
  target: null,
  foreignRelay: false,
  discovery: DISCOVERY_IDLE,
  capabilities: NO_LAN_CAPABILITIES,
}

// Rafraîchissement du nombre de pairs côté hôte, en millisecondes
const PEERS_REFRESH = 2000

let state: LanSessionState = IDLE
const listeners = new Set<() => void>()

function set(next: Partial<LanSessionState>) {
  state = { ...state, ...next }
  listeners.forEach((cb) => cb())
}

export const subscribeSession = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
export const getSession = () => state

// Ce que la plateforme permet (héberger, rechercher, note d'hébergement) vient de la couche
// native, pas du navigateur. Lu une fois pour la vie de l'application ; hors de l'app Tauri,
// ou si la lecture échoue, rien n'est proposé.
let capabilitiesLoading: Promise<void> | undefined

function ensureCapabilities(): Promise<void> {
  if (!capabilitiesLoading) {
    capabilitiesLoading = isTauri()
      ? tauriPlatformCapabilities()
          .then((platform) => set({ capabilities: resolveLanCapabilities(platform) }))
          .catch(() => {})
      : Promise.resolve()
  }
  return capabilitiesLoading
}
void ensureCapabilities()

// Erreur de la couche native ({ code, message }) ou exception quelconque
function describeProblem(e: unknown): LanProblem {
  if (e && typeof e === 'object' && 'code' in e) {
    const { code, message } = e as { code: unknown; message?: unknown }
    return { code: String(code), message: typeof message === 'string' ? message : String(code) }
  }
  return { code: 'error', message: e instanceof Error ? e.message : String(e) }
}

// Recherche des salons du réseau : démarrée par la page quand rien n'est ouvert, arrêtée dès
// qu'un salon l'est ou que la page est quittée (aucune écoute en arrière-plan)
const discovery = createDiscoveryController({
  start: startDiscovery,
  roomId: ROOM_ID,
  describe: describeProblem,
  onChange: (next) => set({ discovery: next }),
})

let peersTimer: ReturnType<typeof setInterval> | undefined

function stopWatchingPeers() {
  clearInterval(peersTimer)
  peersTimer = undefined
}

// Le relais ne diffuse pas son nombre de clients : lecture ponctuelle, seulement pendant l'hébergement
function watchPeers() {
  stopWatchingPeers()
  const refresh = () =>
    void tauriHostPeers()
      .then((peers) => {
        if (state.hosting) set({ hosting: { ...state.hosting, peers } })
      })
      .catch(() => {})
  refresh()
  peersTimer = setInterval(refresh, PEERS_REFRESH)
}

async function startHosting(identity: LanIdentity) {
  if (state.phase !== 'idle') return
  if (!state.capabilities.canHost) {
    set({ problem: { code: 'desktop_only', message: "Héberger un salon n'est possible que dans l'application (bureau ou Android)." } })
    return
  }
  set({ phase: 'starting', problem: null })
  try {
    const current = await tauriHub.current()
    if (current && current.sessionId !== ROOM_SESSION_ID) {
      // Le seul relais de l'app est occupé par une séance ouverte depuis /local
      set({ phase: 'idle', foreignRelay: true })
      return
    }
    // Relais du salon déjà ouvert (rechargement de l'interface) : on le reprend sans le relancer,
    // et son annonce réseau continue côté natif
    const info =
      current ??
      (await tauriHostStart({
        token: ROOM_TOKEN,
        sessionId: ROOM_SESSION_ID,
        port: ROOM_PORT,
        hostUserId: identity.id,
        // Les invités trouvent le salon sans saisir d'adresse
        announce: { name: identity.name, room: ROOM_ID },
      }))

    const room = createLanRoom({
      userId: identity.id,
      userName: identity.name,
      roomId: ROOM_ID,
      transport: createLocalHostTransport(tauriHostBridge, { hostUserId: identity.id }),
    })
    room.start()
    set({
      phase: 'active',
      role: 'host',
      room,
      hosting: { addresses: info.addresses ?? [info.host], port: info.port, peers: null },
      foreignRelay: false,
    })
    watchPeers()
  } catch (e) {
    set({ phase: 'idle', problem: describeProblem(e) })
  }
}

function startJoining(identity: LanIdentity, input: string) {
  if (state.phase !== 'idle') return
  const address = parseLanAddress(input, ROOM_PORT)
  if (!address) {
    set({
      problem: {
        code: 'bad_address',
        message: `Adresse invalide. Exemple : 192.168.1.20 ou 192.168.1.20:${ROOM_PORT} (réseau local uniquement).`,
      },
    })
    return
  }
  storeLastAddress(input)

  // Le transport annonce au relais les ids déjà vus : la room existe après lui
  let room: LanRoom | undefined
  const transport = createLanTransport({
    url: address.url,
    token: ROOM_TOKEN,
    userId: identity.id,
    name: identity.name,
    channels: [ROOM_ID],
    known: async () => room?.knownIds() ?? [],
    // Dans l'app Tauri, le client natif ; sinon le WebSocket du navigateur
    WebSocketImpl: isTauri() ? createTauriWebSocketCtor(WebSocket) : undefined,
  })
  room = createLanRoom({ userId: identity.id, userName: identity.name, roomId: ROOM_ID, transport })
  room.start()
  set({ phase: 'active', role: 'guest', room, target: `${address.host}:${address.port}`, problem: null })
}

async function leave() {
  if (state.phase !== 'active') return
  const { role, room } = state
  stopWatchingPeers()
  room?.stop()
  set({ phase: 'idle', role: null, room: null, hosting: null, target: null, problem: null })
  // Fermer le salon d'un hôte ferme son relais (et donc son annonce) ; quitter en invité ne
  // touche à rien d'autre
  if (role === 'host') {
    try {
      await tauriHub.stop()
    } catch (e) {
      set({ problem: describeProblem(e) })
    }
  }
}

// À l'ouverture de la page : reprend le relais du salon s'il tourne déjà, ou signale qu'une
// séance /local occupe le relais
async function inspectRelay(identity: LanIdentity) {
  await ensureCapabilities()
  if (!state.capabilities.canHost || state.phase !== 'idle') return
  try {
    const current = await tauriHub.current()
    if (!current) return set({ foreignRelay: false })
    if (current.sessionId === ROOM_SESSION_ID) await startHosting(identity)
    else set({ foreignRelay: true })
  } catch {
    /* couche native indisponible */
  }
}

async function closeForeignRelay() {
  await tauriHub.stop().catch(() => {})
  set({ foreignRelay: false })
}

export const lanSession = {
  host: startHosting,
  join: startJoining,
  leave,
  inspect: inspectRelay,
  closeForeignRelay,
  // Recherche des salons : idempotente, sans effet hors de l'app Tauri
  discover: () => {
    if (state.capabilities.canDiscover) discovery.begin()
  },
  stopDiscovery: () => discovery.end(),
  send: (text: string) => state.room?.send(text),
  retry: (id: string) => state.room?.retry(id),
}
