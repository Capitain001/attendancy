//packages\chat\src\lan-room.ts
import type { ChatTransport, TransportStatus } from './engine'
import { sanitizeEnvelope } from './envelope'
import { signEnvelope, type Signer } from './signature'
import type { TransportTrace } from './trace'
import type { Envelope } from './types'

// Salon LAN autonome : un transport, une liste de messages en mémoire et un journal. Aucune
// dépendance au serveur ni à l'outbox : un message part directement au transport et son état
// suit la réponse du relais. Pas de persistance : le relais garde déjà l'historique récent,
// et `known` rattrape à la reconnexion. Durées en millisecondes.

export type RoomMessageStatus = 'sending' | 'sent' | 'failed' | 'received'

export type RoomMessage = {
  id: string
  authorId: string
  authorName: string | null
  content: string
  createdAt: string
  own: boolean
  status: RoomMessageStatus
  // Raison du refus (`failed` seulement) : code du relais ou du transport
  reason: string | null
}

export type RoomEvent =
  | TransportTrace
  | { kind: 'status'; status: TransportStatus; failure: string | null }
  | { kind: 'ack'; id: string; latency: number }
  | { kind: 'failed'; id: string; reason: string }

export type JournalEntry = { at: string; event: RoomEvent }

export type RoomStats = {
  sent: number // confirmés par le relais
  received: number
  failed: number // refus cumulés : un renvoi refusé de nouveau compte à nouveau
  ackLatency: { last: number | null; average: number | null }
}

export type LanRoomState = {
  status: TransportStatus
  failure: string | null
  omitted: number
  messages: RoomMessage[]
  stats: RoomStats
  journal: JournalEntry[]
}

export type LanRoomOptions = {
  userId: string
  userName: string | null
  roomId: string
  transport: ChatTransport
  // Signe les messages envoyés. Sans lui, `sig` reste null. Une erreur du signeur fait échouer
  // send() avant tout affichage : aucun message non signé n'apparaît comme envoyé.
  sign?: Signer
  now?: () => Date
  newId?: () => string
  maxMessages?: number
  maxJournal?: number
}

// Mesures gardées pour la latence moyenne
const MAX_LATENCIES = 20

export function createLanRoom(opts: LanRoomOptions) {
  const {
    userId,
    userName,
    roomId,
    transport,
    sign,
    now = () => new Date(),
    newId = () => crypto.randomUUID(),
    maxMessages = 500,
    maxJournal = 50,
  } = opts

  const listeners = new Set<() => void>()
  // Ids connus (reçus ET envoyés) : dédoublonnage, et liste `known` annoncée au relais
  const ids = new Set<string>()
  // Nos messages : pour renvoyer exactement la même enveloppe (le relais dédoublonne par id)
  const envelopes = new Map<string, Envelope>()
  const latencies: number[] = []
  const offs: (() => void)[] = []

  let state: LanRoomState = {
    status: transport.status(),
    failure: transport.failure?.() ?? null,
    omitted: 0,
    messages: [],
    stats: { sent: 0, received: 0, failed: 0, ackLatency: { last: null, average: null } },
    journal: [],
  }

  // Seul point d'écriture de l'état : un nouvel objet à chaque changement (useSyncExternalStore)
  function commit(next: Partial<LanRoomState>, event?: RoomEvent) {
    const journal = event ? [...state.journal, { at: now().toISOString(), event }].slice(-maxJournal) : state.journal
    state = { ...state, ...next, journal }
    listeners.forEach((cb) => cb())
  }

  function addMessage(message: RoomMessage): RoomMessage[] {
    const all = [...state.messages, message]
    if (all.length <= maxMessages) return all
    for (const dropped of all.slice(0, all.length - maxMessages)) {
      ids.delete(dropped.id)
      envelopes.delete(dropped.id)
    }
    return all.slice(-maxMessages)
  }

  const mark = (id: string, patch: Partial<RoomMessage>) =>
    state.messages.map((m) => (m.id === id ? { ...m, ...patch } : m))

  function recordLatency(latency: number) {
    latencies.push(latency)
    if (latencies.length > MAX_LATENCIES) latencies.shift()
    const average = Math.round(latencies.reduce((sum, l) => sum + l, 0) / latencies.length)
    return { last: latency, average }
  }

  function receive(raw: Envelope) {
    const env = sanitizeEnvelope(raw)
    // Hors salon, de nous-mêmes (déjà affiché) ou déjà vu : ignoré
    if (!env || env.channelId !== roomId || env.authorId === userId || ids.has(env.id)) return
    ids.add(env.id)
    commit({
      messages: addMessage({
        id: env.id,
        authorId: env.authorId,
        authorName: env.authorName ?? null,
        content: env.content,
        createdAt: env.createdAt,
        own: false,
        status: 'received',
        reason: null,
      }),
      stats: { ...state.stats, received: state.stats.received + 1 },
    })
  }

  async function deliver(env: Envelope) {
    const startedAt = now().getTime()
    try {
      await transport.send(env)
      const latency = now().getTime() - startedAt
      commit(
        {
          messages: mark(env.id, { status: 'sent', reason: null }),
          stats: { ...state.stats, sent: state.stats.sent + 1, ackLatency: recordLatency(latency) },
        },
        { kind: 'ack', id: env.id, latency },
      )
    } catch (e) {
      // Raison du relais ou du transport (not_connected, bad_content, rate_limited...)
      const reason = (e instanceof Error && e.message) || 'unknown'
      commit(
        {
          messages: mark(env.id, { status: 'failed', reason }),
          stats: { ...state.stats, failed: state.stats.failed + 1 },
        },
        { kind: 'failed', id: env.id, reason },
      )
    }
  }

  async function send(content: string) {
    const text = content.trim()
    if (!text) return
    const env: Envelope = {
      v: 1,
      id: newId(),
      channelId: roomId,
      authorId: userId,
      authorName: userName,
      content: text,
      parentId: null,
      createdAt: now().toISOString(),
      sig: null,
    }
    // Signée avant l'affichage ; l'enveloppe gardée pour les renvois porte donc la même signature
    if (sign) env.sig = await signEnvelope(sign, env)
    ids.add(env.id)
    envelopes.set(env.id, env)
    commit({
      messages: addMessage({
        id: env.id,
        authorId: userId,
        authorName: userName,
        content: text,
        createdAt: env.createdAt,
        own: true,
        status: 'sending',
        reason: null,
      }),
    })
    await deliver(env)
  }

  async function retry(id: string) {
    const env = envelopes.get(id)
    if (!env || state.messages.find((m) => m.id === id)?.status !== 'failed') return
    commit({ messages: mark(id, { status: 'sending', reason: null }) })
    await deliver(env)
  }

  function start() {
    if (offs.length > 0) return
    offs.push(
      transport.onStatus((status) => {
        const failure = transport.failure?.() ?? null
        commit({ status, failure, omitted: transport.omitted?.() ?? 0 }, { kind: 'status', status, failure })
      }),
      transport.onReceive(receive),
    )
    if (transport.onTrace) offs.push(transport.onTrace((t) => commit({}, t)))
    transport.start()
  }

  function stop() {
    if (offs.length === 0) return
    // Arrêt AVANT le désabonnement : le statut « closed » est ainsi enregistré
    transport.stop()
    offs.splice(0).forEach((off) => off())
  }

  return {
    name: transport.name,
    start,
    stop,
    send,
    retry,
    // Ids déjà vus, à annoncer au relais pour qu'il n'les renvoie pas à la reconnexion
    knownIds: () => [...ids],
    getState: () => state,
    subscribe: (cb: () => void) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
  }
}

export type LanRoom = ReturnType<typeof createLanRoom>
