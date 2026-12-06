import {
  createBridgeDown,
  createBridgeUp,
  envelopeVolume,
  type BridgeDown,
  type BridgeEvent,
  type BridgeOutcome,
  type BridgeUp,
  type BridgeUpEvent,
  type Envelope,
} from '@attendancy/chat'
import { supabase } from '@attendancy/auth'
import { isInternetEnabled, subscribeInternet } from '@attendancy/cache'
import { ERROR_CODES } from '@/config/constants'
import { createRelayedMessagesAction, getBridgeMessagesAction } from '@/services/message/actions'
import { BRIDGE_SIGNAL_EVENT, bridgeTopic } from '@/services/message/constants'
import { MESSAGE } from '@/services/message/policy'
import { tauriHostBridge, tauriHostRelayed } from '../native/host'
import { pickCatchUp, toOutcomes, toRelayedInput, toVerdicts, type BridgeCursor } from './bridge-map'
import { createBridgeSignal, type SignalClient } from './bridge-signal'
import { readBridgeEnabled, storeBridgeEnabled } from './local-prefs'

// Pont LAN, deux sens : branche les moteurs génériques (packages/chat) sur le serveur central et
// sur le relais de l'hôte.
// - descente : getBridgeMessagesAction -> lan_host_post_relayed (createBridgeDown) ;
// - montée : messages reçus du LAN (HostBridge.onMessage) -> createRelayedMessagesAction (createBridgeUp).
// Store hors React, comme session.ts : un seul pont à la fois.
//
// Le pont suit la vie du relais d'une séance /local (voir LocalHostProvider), sauf si
// l'utilisateur l'a coupé (setBridgeEnabled, préférence gardée sur l'appareil, actif par défaut).
// Le salon autonome /lan est exclu : pas de compte, donc rien à lire ni à écrire sur le serveur.
// Il s'arrête de lui-même quand Internet est désactivé (phase 'paused'), et reprend quand il revient.
//
// Volumes : en octets (voir packages/chat/src/volume.ts). Descente : ce qui a été LU sur le
// serveur ; montée : ce qui a été ENVOYÉ avec succès. Les compteurs repartent de zéro à chaque
// démarrage du pont (relais rouvert, pont rallumé).
//
// Rattrapage de la montée : la montée n'écoute que les messages reçus EN DIRECT. À chaque démarrage
// du pont, le relais peut déjà garder des messages du LAN que le serveur n'a jamais vus (reçus avant
// le pont, pendant qu'il était coupé, ou avant un rechargement de l'interface). Une fois, après le
// premier cycle de descente réussi, l'instantané du relais est donc relu et proposé à la montée,
// moins ce que la descente a déjà lu sur le serveur et les messages de l'hôte (voir pickCatchUp).
// Ce qui reste connu du serveur est accepté tel quel par lui (rejeu cherché avant tout contrôle).

export type BridgeDownState = {
  cycles: number
  fetched: number
  posted: number
  known: number
  skipped: number
  volume: number
  problem: string | null
}

export type BridgeUpState = {
  cycles: number
  sent: number
  done: number
  retried: number
  dropped: number
  // Messages du LAN écartés faute de signature
  skipped: number
  // Messages perdus par débordement de la file
  evicted: number
  volume: number
  queued: number
  problem: string | null
}

export type BridgeState = {
  // Interrupteur de l'utilisateur
  enabled: boolean
  // stopped : pas de relais de séance, pont coupé ou relais fermé ; active : le pont tourne ;
  // paused : Internet désactivé, le pont attend son retour
  phase: 'stopped' | 'active' | 'paused'
  down: BridgeDownState
  up: BridgeUpState
}

const ZERO_DOWN: BridgeDownState = { cycles: 0, fetched: 0, posted: 0, known: 0, skipped: 0, volume: 0, problem: null }
const ZERO_UP: BridgeUpState = {
  cycles: 0,
  sent: 0,
  done: 0,
  retried: 0,
  dropped: 0,
  skipped: 0,
  evicted: 0,
  volume: 0,
  queued: 0,
  problem: null,
}

// Messages rattrapés au plus par canal : l'historique initial de la descente
const CATCH_UP_PER_CHANNEL = 50

let state: BridgeState = { enabled: readBridgeEnabled(), phase: 'stopped', down: ZERO_DOWN, up: ZERO_UP }
const listeners = new Set<() => void>()

function set(next: Partial<BridgeState>) {
  state = { ...state, ...next }
  listeners.forEach((cb) => cb())
}

const patchDown = (patch: Partial<BridgeDownState>) => set({ down: { ...state.down, ...patch } })
const patchUp = (patch: Partial<BridgeUpState>) => set({ up: { ...state.up, ...patch } })

export const subscribeBridge = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
export const getBridge = () => state

// Refus du serveur qui se résorbent seuls : le parent n'est pas encore là ou la clé de l'auteur
// n'est pas encore enregistrée (NOT_FOUND), ou le serveur est momentanément indisponible.
// Tout autre refus (signature invalide, auteur hors du canal...) est définitif.
const RETRYABLE_CODES: readonly string[] = [
  ...MESSAGE.RETRYABLE_CODES,
  ERROR_CODES.UNAVAILABLE,
  ERROR_CODES.SERVER,
]

// Ce qui est en marche : tant que `channels` est posée, un relais de séance existe
let channels: (() => string[]) | null = null
// Identité de l'hôte : ses messages partent déjà par son moteur, le rattrapage les écarte
let hostId: string | null = null
let orgId: string | null = null
let down: BridgeDown | null = null
let up: BridgeUp | null = null
let offInternet: (() => void) | null = null
// Chaque run() ouvre une génération : un événement tardif d'un pont arrêté ne touche plus l'état
let token = 0

const phaseNow = (): BridgeState['phase'] => (isInternetEnabled() ? 'active' : 'paused')

function halt() {
  token += 1
  down?.stop()
  up?.stop()
  offInternet?.()
  down = null
  up = null
  offInternet = null
}

// Volume d'une lecture du serveur : les messages des pages reçues
const volumeOf = (outcomes: BridgeOutcome<BridgeCursor>[]) =>
  outcomes.reduce(
    (sum, o) => ('page' in o ? sum + o.page.items.reduce((n, env) => n + envelopeVolume(env), 0) : sum),
    0,
  )

// Envoi d'un lot au serveur : un verdict par message. Un lot refusé en bloc (session expirée...)
// fait échouer l'envoi entier, il sera repris plus tard.
async function sendUp(items: Envelope[]) {
  const res = await createRelayedMessagesAction(items.map(toRelayedInput))
  if (!('data' in res) || !res.data) throw new Error('error' in res ? res.error : 'Réponse vide')
  return toVerdicts(res.data, RETRYABLE_CODES)
}

function run() {
  halt()
  const wanted = channels
  if (!wanted || !state.enabled) {
    set({ phase: 'stopped' })
    return
  }
  const mine = token
  const alive = () => mine === token

  // Ids lus sur le serveur avant le rattrapage : inutile de les lui renvoyer. Libéré ensuite.
  let serverIds: Set<string> | null = new Set()
  let caughtUp = false

  // Une fois par démarrage du pont : l'instantané du relais, proposé à la montée
  const catchUp = async () => {
    const known: ReadonlySet<string> = serverIds ?? new Set<string>()
    serverIds = null
    try {
      const all = await tauriHostBridge.snapshot()
      if (!alive()) return
      up?.add(pickCatchUp(all, { hostUserId: hostId, known, perChannel: CATCH_UP_PER_CHANNEL }))
    } catch (e) {
      // Relais indisponible : rien à rattraper maintenant, les messages en direct continuent
      console.warn('Pont LAN (rattrapage) :', e)
    }
  }

  const onDown = (e: BridgeEvent) => {
    if (!alive()) return
    if (e.kind === 'fetch_failed' || e.kind === 'channel_failed' || e.kind === 'stopped') {
      console.warn('Pont LAN :', e)
    }
    switch (e.kind) {
      case 'cycle':
        patchDown({
          cycles: state.down.cycles + 1,
          fetched: state.down.fetched + e.fetched,
          posted: state.down.posted + e.posted,
          known: state.down.known + e.known,
          skipped: state.down.skipped + e.skipped,
          problem: null,
        })
        // Premier cycle réussi : la descente a lu l'historique récent du serveur, on sait ce
        // qu'il connaît déjà
        if (!caughtUp) {
          caughtUp = true
          void catchUp()
        }
        break
      case 'fetch_failed':
      case 'channel_failed':
        patchDown({ problem: e.reason || 'lecture impossible' })
        break
      case 'stopped':
        // Relais fermé : plus rien à alimenter ni à lire, ni dans un sens ni dans l'autre
        halt()
        set({ phase: 'stopped', down: { ...state.down, problem: 'Relais fermé' } })
        break
      case 'channel_parked':
        break
    }
  }

  const onUp = (e: BridgeUpEvent) => {
    if (!alive()) return
    if (e.kind === 'up_failed' || e.kind === 'up_dropped') console.warn('Pont LAN (montée) :', e)
    switch (e.kind) {
      case 'up_cycle':
        patchUp({
          cycles: state.up.cycles + 1,
          sent: state.up.sent + e.sent,
          done: state.up.done + e.done,
          retried: state.up.retried + e.retried,
          dropped: state.up.dropped + e.dropped,
          volume: state.up.volume + e.volume,
          queued: e.queued,
          problem: null,
        })
        break
      case 'up_skipped':
        patchUp({ skipped: state.up.skipped + 1 })
        break
      case 'up_overflow':
        patchUp({ evicted: state.up.evicted + e.evicted })
        break
      case 'up_failed':
        patchUp({ problem: e.reason || 'envoi impossible' })
        break
      case 'up_dropped':
        break
    }
  }

  const self = hostId
  const signal =
    orgId && self
      ? createBridgeSignal({
          client: supabase as unknown as SignalClient,
          topic: bridgeTopic(orgId),
          event: BRIDGE_SIGNAL_EVENT,
          selfUserId: self,
          channels: wanted,
          internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
        })
      : undefined

  down = createBridgeDown<BridgeCursor>({
    channels: wanted,
    fetch: async (requests) => {
      const res = await getBridgeMessagesAction({
        channels: requests.map(({ channelId, cursor }) => ({ channelId, cursor })),
      })
      // Lot refusé en bloc (session expirée...) : la lecture entière échoue, nouvel essai plus tard
      if (!('data' in res) || !res.data) throw new Error('error' in res ? res.error : 'Réponse vide')
      const outcomes = toOutcomes(res.data, MESSAGE.ERRORS.NOT_MEMBER.code)
      if (alive()) {
        patchDown({ volume: state.down.volume + volumeOf(outcomes) })
        const ids = serverIds
        if (ids) {
          for (const o of outcomes) if ('page' in o) for (const env of o.page.items) ids.add(env.id)
        }
      }
      return outcomes
    },
    post: tauriHostRelayed.postRelayed,
    internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
    signal,
    onEvent: onDown,
  })

  // Source de la montée : les messages acceptés depuis le réseau local. Le relais n'y met ni
  // ceux de l'hôte (déjà envoyés par son moteur) ni ceux descendus du serveur : pas de boucle.
  up = createBridgeUp({
    subscribe: tauriHostBridge.onMessage,
    send: sendUp,
    internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
    onEvent: onUp,
  })

  // La phase suit l'interrupteur Internet (les moteurs, eux, se mettent en pause seuls)
  offInternet = subscribeInternet(() => {
    if (alive()) set({ phase: phaseNow() })
  })
  set({ phase: phaseNow(), down: ZERO_DOWN, up: ZERO_UP })
  down.start()
  up.start()
}

// `channelsFn` : relue à chaque cycle ; `hostUserId` : identité de l'hôte ; `organizationId` :
// sujet du signal (absent : lecture au minuteur seul). Rend la fonction d'arrêt.
// Appelée à l'ouverture d'un relais de séance : le pont démarre sauf si l'utilisateur l'a coupé.
export function startBridge(channelsFn: () => string[], hostUserId: string, organizationId?: string): () => void {
  channels = channelsFn
  hostId = hostUserId
  orgId = organizationId ?? null
  run()
  return () => {
    // Un démarrage plus récent a repris la main : cet arrêt ne le concerne plus
    if (channels !== channelsFn) return
    channels = null
    hostId = null
    orgId = null
    run()
  }
}

// Interrupteur de l'utilisateur : coupe ou rallume le pont sans toucher au relais ni à Internet.
// Rallumé, il repart de zéro (curseurs, file de montée, compteurs) puis rattrape le relais.
export function setBridgeEnabled(enabled: boolean) {
  storeBridgeEnabled(enabled)
  set({ enabled })
  run()
}
