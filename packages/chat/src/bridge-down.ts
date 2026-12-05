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
// Durées (interval, maxInterval, delay) : en millisecondes.
//
// Cycle : lecture des canaux par lots (un curseur par canal, tenu en mémoire), puis insertion des
// messages un à un. Le curseur d'un canal n'avance qu'une fois SA page entièrement traitée.
// Une page pleine (`more`) est relue tout de suite, dans la limite de maxChain lectures d'affilée.
// Une lecture qui échoue (réseau...) rallonge le délai (x2 à chaque échec, plafonné).
// Internet désactivé : aucune lecture, aucun cycle planifié ; il reprend au retour d'Internet.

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

export type BridgeDownDeps<Cursor> = {
  // Canaux à lire, relus à chaque cycle
  channels: () => string[]
  // Lit un lot de canaux. Rejette si la lecture entière échoue.
  fetch: (requests: BridgeRequest<Cursor>[]) => Promise<BridgeOutcome<Cursor>[]>
  // Insère dans le relais LAN. true = nouveau, false = déjà connu. Rejette avec la raison du refus.
  post: (env: Envelope) => Promise<boolean>
  // Interrupteur Internet de l'application
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
  interval?: number
  maxInterval?: number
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
    interval = 10_000,
    maxInterval = 60_000,
    batchSize = 20,
    maxChain = 20,
    onEvent,
  } = deps

  const cursors = new Map<string, Cursor>()
  const parked = new Set<string>()
  let active = false
  // Chaque start() ouvre une génération : un cycle en vol après stop() ne livre ni ne planifie rien
  let generation = 0
  let inFlight = -1
  let failures = 0
  let chain = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let unsubscribe: (() => void) | undefined

  // Informatif : aucun comportement n'en dépend
  const emit = (e: BridgeEvent) => {
    try {
      onEvent?.(e)
    } catch {
      /* un observateur défaillant n'arrête pas le pont */
    }
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    const mine = generation
    timer = setTimeout(() => void cycle(mine), delay)
  }

  function stop() {
    if (!active) return
    active = false
    generation += 1
    clearTimeout(timer)
    timer = undefined
    unsubscribe?.()
    unsubscribe = undefined
  }

  function start() {
    if (active) return
    active = true
    generation += 1
    cursors.clear()
    parked.clear()
    failures = 0
    chain = 0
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
      schedule(0)
    })
    schedule(0)
  }

  async function cycle(mine: number) {
    if (mine !== generation || inFlight === mine) return
    inFlight = mine
    let delay: number | null = null
    try {
      delay = await read(mine)
    } finally {
      if (inFlight === mine) inFlight = -1
    }
    if (delay !== null && mine === generation) schedule(delay)
  }

  // Un cycle. Rend le délai avant le suivant, ou null : arrêté ou Internet coupé, rien à planifier.
  async function read(mine: number): Promise<number | null> {
    if (!internet.enabled()) return null
    const stats = { channels: 0, fetched: 0, posted: 0, known: 0, skipped: 0 }
    let more = false
    try {
      const wanted = channels().filter((id) => !parked.has(id))
      stats.channels = wanted.length
      for (let i = 0; i < wanted.length; i += batchSize) {
        const requests = wanted
          .slice(i, i + batchSize)
          .map((channelId) => ({ channelId, cursor: cursors.get(channelId) }))
        const outcomes = await fetch(requests)
        if (mine !== generation) return null
        for (const outcome of outcomes) {
          const flow = await ingest(mine, outcome, stats)
          if (flow === 'stop') return null
          if (flow === 'more') more = true
        }
      }
    } catch (e) {
      failures += 1
      const delay = Math.min(interval * 2 ** failures, maxInterval)
      emit({ kind: 'fetch_failed', reason: reasonOf(e), delay })
      return delay
    }
    failures = 0
    emit({ kind: 'cycle', ...stats })
    // Page pleine : relire tout de suite, mais pas indéfiniment
    if (more && chain < maxChain) {
      chain += 1
      return 0
    }
    chain = 0
    return interval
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
