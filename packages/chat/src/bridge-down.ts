//packages/chat/src/bridge-down.ts
import type { Envelope } from './types'

// Descente du pont : un appareil connecté au LAN ET à Internet recopie dans le relais LAN les
// messages que le serveur central a reçus et que le réseau local n'a pas encore. Le serveur est la
// vérité, le LAN du « au mieux » : si une lecture ou une insertion échoue, on réessaie au cycle
// suivant, rien n'est perdu (insérer deux fois est sans effet : le relais déduplique par id).
//
// Module générique, sans notion métier ni serveur ni relais : tout est injecté. Les messages
// gardent leur auteur d'origine ; le pont n'est jamais une identité d'auteur.
//
// Durées (interval, maxInterval, safety, coalesce, gap, delay) : en millisecondes.
//
// Cycle : lecture des canaux par lots (un curseur par canal, tenu en mémoire), puis insertion des
// messages un à un. Le curseur d'un canal n'avance qu'une fois SA page entièrement traitée.
// Une page pleine (`more`) est relue tout de suite, dans la limite de maxChain lectures d'affilée.
// Une lecture qui échoue (réseau...) rallonge le délai (x2 à chaque échec, plafonné).
// Internet désactivé : aucune lecture, aucun cycle planifié ; il reprend au retour d'Internet.
//
// Signal (optionnel) : un canal temps réel léger dit « un message vient d'arriver dans ce canal »,
// sans le transporter. Il ne remplace jamais la lecture par curseur, qui reste la source de vérité :
// il ne fait qu'avancer le moment de la lire.
// - Signal reçu : seul le canal concerné est relu (cycle ciblé), après `coalesce` pour regrouper une
//   rafale et pas plus d'une lecture ciblée par `gap`. Un signal reçu pendant une lecture n'est pas
//   perdu : il déclenche une relecture après `gap`. Les signaux sont ignorés avant le premier cycle
//   complet réussi, pendant un recul après échec, pour un canal écarté ou hors de l'hôte, ou hors ligne.
// - Signal connecté : le cycle complet devient un filet de sécurité espacé de `safety`. Signal
//   absent ou coupé : rythme normal (`interval`).
// - À chaque (re)connexion du signal : cycle complet immédiat.
// - Le délai croissant après échec reste toujours prioritaire : aucun signal, ni connexion ni perte
//   du signal, ne le contourne. Une panne réseau coupe souvent aussi le temps réel, qui signale
//   sa perte à chaque tentative de reconnexion.

export type BridgePage<Cursor> = {
  items: Envelope[]
  // Curseur à rendre à la prochaine lecture de ce canal
  next: Cursor
  // La page est pleine : il reste des messages à lire tout de suite
  more: boolean
}

export type BridgeRequest<Cursor> = { channelId: string; cursor: Cursor | undefined }

// `error: 'not_member'` : le serveur refuse ce canal à l'hôte, il n'est plus demandé de la séance.
// Toute autre erreur est notée et le canal réessayé au cycle suivant.
export type BridgeOutcome<Cursor> =
  | { channelId: string; page: BridgePage<Cursor> }
  | { channelId: string; error: string }

export type BridgeEvent =
  // Fin d'un cycle : messages lus, insérés (nouveaux), déjà connus du relais, sautés (refusés)
  | { kind: 'cycle'; channels: number; fetched: number; posted: number; known: number; skipped: number }
  // Canal écarté pour la séance (refusé par le serveur ou par le relais)
  | { kind: 'channel_parked'; channelId: string }
  // Canal non traité ce cycle (erreur du serveur ou refus inconnu du relais) : curseur gardé
  | { kind: 'channel_failed'; channelId: string; reason: string }
  // Lecture impossible (réseau...) : prochaine tentative dans `delay`
  | { kind: 'fetch_failed'; reason: string; delay: number }
  // Le pont s'est arrêté de lui-même
  | { kind: 'stopped'; reason: string }

export type BridgeSignal = {
  subscribe: (onWake: (channelId: string) => void, onConnection: (connected: boolean) => void) => () => void
}

export type BridgeDownDeps<Cursor> = {
  // Canaux à lire, relus à chaque cycle
  channels: () => string[]
  // Lit un lot de canaux. Rejette si la lecture entière échoue.
  fetch: (requests: BridgeRequest<Cursor>[]) => Promise<BridgeOutcome<Cursor>[]>
  // Insère dans le relais LAN. true = nouveau, false = déjà connu. Rejette avec la raison du refus.
  post: (env: Envelope) => Promise<boolean>
  // Interrupteur Internet de l'application
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
  signal?: BridgeSignal
  interval?: number
  maxInterval?: number
  // Intervalle entre cycles complets quand le signal est connecté
  safety?: number
  coalesce?: number
  gap?: number
  // Canaux par lecture (le serveur en borne le nombre)
  batchSize?: number
  // Lectures immédiates d'affilée quand les pages sont pleines
  maxChain?: number
  onEvent?: (e: BridgeEvent) => void
}

export interface BridgeDown {
  /** Démarre : les curseurs repartent de zéro (historique initial puis incrémental). */
  start(): void
  stop(): void
}

// Refus du relais qui ne concernent que CE message : il est sauté, le curseur avance.
// Tout autre refus garde le curseur du canal et réessaie au cycle suivant.
const SKIPPED = new Set(['bad_version', 'bad_id', 'bad_channel', 'bad_author', 'bad_content'])

// Raison d'un rejet : Error('x'), { code: 'x' } (erreur Tauri sérialisée) ou chaîne.
function reasonOf(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  if (e && typeof e === 'object' && 'code' in e) return String((e as { code: unknown }).code)
  return ''
}

type Flow = 'next' | 'more' | 'stop'

export function createBridgeDown<Cursor>(deps: BridgeDownDeps<Cursor>): BridgeDown {
  const {
    channels,
    fetch,
    post,
    internet,
    signal,
    interval = 10_000,
    maxInterval = 60_000,
    safety = 45_000,
    coalesce = 500,
    gap = 3_000,
    batchSize = 20,
    maxChain = 20,
    onEvent,
  } = deps

  const cursors = new Map<string, Cursor>()
  const parked = new Set<string>()
  const woken = new Set<string>()
  let active = false
  // Chaque start() ouvre une génération : un cycle en vol après stop() ne livre ni ne planifie rien
  let generation = 0
  let inFlight = -1
  let failures = 0
  let chain = 0
  let connected = false
  let caughtUp = false
  let fullDue = 0
  let wakeSince = 0
  let lastWake = 0
  let urgent = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let unsubscribe: (() => void) | undefined
  let unsubscribeSignal: (() => void) | undefined

  // Informatif : aucun comportement n'en dépend
  const emit = (e: BridgeEvent) => {
    try {
      onEvent?.(e)
    } catch {
      /* un observateur défaillant n'arrête pas le pont */
    }
  }

  function plan() {
    clearTimeout(timer)
    timer = undefined
    if (!active || !internet.enabled()) return
    const now = Date.now()
    let due = fullDue
    if (woken.size > 0 && failures === 0) {
      const wakeDue = urgent ? now : Math.max(wakeSince + coalesce, lastWake + gap)
      due = Math.min(due, wakeDue)
    }
    const mine = generation
    timer = setTimeout(() => void cycle(mine), Math.max(0, due - now))
  }

  function replan() {
    if (inFlight !== generation) plan()
  }

  function stop() {
    if (!active) return
    active = false
    generation += 1
    clearTimeout(timer)
    timer = undefined
    unsubscribe?.()
    unsubscribe = undefined
    unsubscribeSignal?.()
    unsubscribeSignal = undefined
    woken.clear()
    connected = false
  }

  function start() {
    if (active) return
    active = true
    generation += 1
    cursors.clear()
    parked.clear()
    woken.clear()
    failures = 0
    chain = 0
    connected = false
    caughtUp = false
    fullDue = 0
    wakeSince = 0
    lastWake = 0
    urgent = false
    unsubscribe = internet.subscribe(() => {
      // Coupé : plus rien de planifié (une lecture déjà en vol finit, sans suite).
      if (!internet.enabled()) {
        clearTimeout(timer)
        timer = undefined
        return
      }
      // Revenu : lire tout de suite, depuis les curseurs gardés (rattrapage)
      failures = 0
      chain = 0
      fullDue = 0
      replan()
    })
    unsubscribeSignal = signal?.subscribe(wake, connection)
    plan()
  }

  function wake(channelId: string) {
    if (!active || !caughtUp || failures > 0 || !internet.enabled()) return
    if (parked.has(channelId) || !channels().includes(channelId)) return
    if (woken.size === 0) wakeSince = Date.now()
    woken.add(channelId)
    replan()
  }

  function connection(isConnected: boolean) {
    if (!active) return
    connected = isConnected
    if (isConnected) {
      if (caughtUp && failures === 0) {
        fullDue = Date.now()
        chain = 0
      }
    } else if (failures === 0) {
      // Pendant un recul après échec, `fullDue` est déjà l'échéance du prochain essai.
      // Une perte Realtime ne doit pas la ramener à `interval`.
      fullDue = Math.min(fullDue, Date.now() + interval)
    }
    replan()
  }

  async function cycle(mine: number) {
    if (mine !== generation || inFlight === mine) return
    inFlight = mine
    try {
      await read(mine, Date.now() >= fullDue)
    } finally {
      if (inFlight === mine) inFlight = -1
    }
    if (mine === generation) plan()
  }

  // Un cycle complet ou ciblé. Le prochain passage est planifié après sa fin.
  async function read(mine: number, full: boolean) {
    if (!internet.enabled()) return
    const stats = { channels: 0, fetched: 0, posted: 0, known: 0, skipped: 0 }
    const targeted = [...woken]
    woken.clear()
    wakeSince = 0
    urgent = false
    const wanted = full
      ? channels().filter((id) => !parked.has(id))
      : targeted.filter((id) => !parked.has(id))
    if (!full && wanted.length === 0) return
    if (!full) lastWake = Date.now()
    stats.channels = wanted.length
    let more: string[]
    try {
      more = []
      for (let i = 0; i < wanted.length; i += batchSize) {
        const requests = wanted
          .slice(i, i + batchSize)
          .map((channelId) => ({ channelId, cursor: cursors.get(channelId) }))
        const outcomes = await fetch(requests)
        if (mine !== generation) return
        for (const outcome of outcomes) {
          const flow = await ingest(mine, outcome, stats)
          if (flow === 'stop') return
          if (flow === 'more') more.push(outcome.channelId)
        }
      }
    } catch (e) {
      failures += 1
      const delay = Math.min(interval * 2 ** failures, maxInterval)
      fullDue = Date.now() + delay
      emit({ kind: 'fetch_failed', reason: reasonOf(e), delay })
      return
    }
    failures = 0
    emit({ kind: 'cycle', ...stats })
    if (full) {
      caughtUp = true
      if (more.length > 0 && chain < maxChain) {
        chain += 1
        fullDue = Date.now()
      } else {
        chain = 0
        fullDue = Date.now() + (connected ? safety : interval)
      }
      return
    }

    if (more.length === 0) {
      chain = 0
      return
    }
    more.forEach((id) => woken.add(id))
    wakeSince = Date.now()
    if (chain < maxChain) {
      chain += 1
      urgent = true
    } else {
      chain = 0
    }
  }

  async function ingest(
    mine: number,
    outcome: BridgeOutcome<Cursor>,
    stats: { fetched: number; posted: number; known: number; skipped: number },
  ): Promise<Flow> {
    const { channelId } = outcome
    if ('error' in outcome) {
      if (outcome.error === 'not_member') {
        parked.add(channelId)
        emit({ kind: 'channel_parked', channelId })
      } else {
        emit({ kind: 'channel_failed', channelId, reason: outcome.error })
      }
      return 'next'
    }

    const { items, next, more } = outcome.page
    stats.fetched += items.length
    for (const env of items) {
      try {
        const isNew = await post(env)
        if (mine !== generation) return 'stop'
        if (isNew) stats.posted += 1
        else stats.known += 1
      } catch (e) {
        if (mine !== generation) return 'stop'
        const reason = reasonOf(e)
        // Relais fermé : plus rien à alimenter
        if (reason === 'NotRunning') {
          stop()
          emit({ kind: 'stopped', reason: 'not_running' })
          return 'stop'
        }
        // Canal hors de ceux que le relais accepte
        if (reason === 'not_member') {
          parked.add(channelId)
          emit({ kind: 'channel_parked', channelId })
          return 'next'
        }
        if (SKIPPED.has(reason)) {
          stats.skipped += 1
          continue
        }
        // Refus inconnu : curseur gardé, ce canal sera relu au cycle suivant
        emit({ kind: 'channel_failed', channelId, reason })
        return 'next'
      }
    }
    // Page entière traitée : le curseur peut avancer
    cursors.set(channelId, next)
    return more ? 'more' : 'next'
  }

  return { start, stop }
}
