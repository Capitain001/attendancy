le plan qui a cree le besoin de passser la clee public , il ecrit en async sig 

//docs\tasks\plan-lan-cluster-1.md

Étape 1 : la signature est posée à la création du message, une seule fois, puis stockée dans l'outbox. Le chemin serveur (Étape 3) et le chemin LAN réutilisent ainsi la même `sig`. Le relais Rust n'est pas touché.

**Décisions de forme**
- Format signé : un tableau JSON à ordre fixe, préfixé par une étiquette de version (`attendancy-msg-v1`), encodé en UTF-8. Il couvre `v`, `id`, `channelId`, `authorId`, `content`, `parentId` et `createdAt`. `authorName` et `sig` sont exclus.
- `Signer` est injecté : l'algorithme et le stockage de la clé restent hors du moteur. WebCrypto Ed25519 n'existe pas sur les vieux WebView Android, donc le signeur viendra de Rust ou d'une lib, au choix à l'étape de câblage.
- `retry` avec changement de `parentId` re-signe le message, puisque `parentId` est signé.
- Sans `sign` fourni, rien ne change : `sig` reste `null`.

```ts
//packages\chat\src\signature.ts
import type { Envelope } from './types'

// Signature d'une enveloppe : l'auteur signe, le serveur central vérifie (étape 3).
// Le moteur ne connaît ni l'algorithme ni la clé : le signeur est injecté.
// Valeur retournée : la signature encodée en chaîne (champ `sig` de l'enveloppe).
export type Signer = (payload: Uint8Array) => Promise<string>

// Champs couverts par la signature. `authorName` (affichage, modifiable) et `sig` sont exclus.
export type SignedFields = Pick<
  Envelope,
  'v' | 'id' | 'channelId' | 'authorId' | 'content' | 'parentId' | 'createdAt'
>

// Étiquette de domaine : une signature faite pour un autre usage ne peut pas être rejouée ici.
// Tout changement de format incrémente la version dans l'étiquette.
const DOMAIN = 'attendancy-msg-v1'

// Format canonique : tableau JSON à ordre FIXE (jamais un objet, dont l'ordre des clés n'est
// pas un contrat), chaînes échappées par JSON.stringify, encodage UTF-8. Le serveur doit
// reconstruire exactement les mêmes octets à partir de l'enveloppe reçue.
export function signingPayload(f: SignedFields): Uint8Array {
  const canonical = JSON.stringify([
    DOMAIN,
    f.v,
    f.id,
    f.channelId,
    f.authorId,
    f.content,
    f.parentId ?? null,
    f.createdAt,
  ])
  return new TextEncoder().encode(canonical)
}

export function signEnvelope(sign: Signer, f: SignedFields): Promise<string> {
  return sign(signingPayload(f))
}
```

```ts
//packages\chat\src\types.ts
export type Envelope = {
  v: 1
  id: string
  channelId: string
  authorId: string
  authorName?: string | null
  content: string
  parentId?: string | null
  createdAt: string
  sig?: string | null
}

export type OutboxItem = {
  id: string
  userId: string
  channelId: string
  content: string
  parentId: string | null
  createdAt: string
  // Signature posée à la création (et refaite si parentId change) : un renvoi, vers le serveur
  // comme vers un transport, repart avec la même. Absente = message non signé.
  sig?: string | null
  status: 'pending' | 'failed'
  error?: string
}

// Statut de livraison d'un message dans le flux de synchronisation.
// Volontairement dupliqué dans @attendancy/ui (le package reste sans dépendance) :
// les deux unions doivent rester identiques. Toute divergence est détectée
// à la compilation dans useChat, où le statut est assigné sans conversion.
export type MessageStatus = 'pending' | 'sent' | 'failed' | 'unverified'

// Message normalisé issu de la fusion serveur + outbox + inbox
// (distinct du ChatMessage de @attendancy/ui, qui est un type de vue)
export type SyncMessage = {
  id: string
  channelId: string
  authorId: string
  authorName?: string | null
  content: string
  parentId: string | null
  createdAt: string
  status: MessageStatus
}

// Message tel que persisté localement, sans statut de livraison
export type PersistedMessage = Omit<SyncMessage, 'status'>

export type SendResult = { data: unknown } | { error: string; retryable?: boolean }
```

```ts
//packages\chat\src\outbox.ts
import type { KVStore } from './store'
import type { OutboxItem } from './types'

export const byCreatedAt = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)

export type Outbox = ReturnType<typeof createOutbox>

export function createOutbox({
  store,
  userId,
  crossTab = false,
}: {
  store: KVStore<OutboxItem>
  userId: string
  crossTab?: boolean
}) {
  const listeners = new Set<() => void>()
  const bc =
    crossTab && typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`attendancy-outbox:${userId}`)
      : null
  bc?.addEventListener('message', () => listeners.forEach((l) => l()))

  const emit = () => {
    listeners.forEach((l) => l())
    bc?.postMessage(1)
  }

  // Toujours filtré par userId : un autre compte sur l'appareil ne voit ni ne
  // flush jamais les messages en attente du précédent.
  async function list(channelId?: string) {
    const all = (await store.entries())
      .map(([, v]) => v)
      .filter((i) => i.userId === userId && (!channelId || i.channelId === channelId))
    return all.sort(byCreatedAt)
  }

  async function add(item: Omit<OutboxItem, 'status' | 'userId'>) {
    const full: OutboxItem = { ...item, userId, status: 'pending' }
    await store.set(item.id, full)
    emit()
    return full
  }

  async function patch(id: string, change: Partial<OutboxItem>) {
    const cur = await store.get(id)
    if (!cur || cur.userId !== userId) return
    await store.set(id, { ...cur, ...change })
    emit()
  }

  async function remove(id: string) {
    const cur = await store.get(id)
    if (!cur || cur.userId !== userId) return
    await store.del(id)
    emit()
  }

  return {
    list,
    add,
    remove,
    markFailed: (id: string, error: string) => patch(id, { status: 'failed', error }),
    // `sig` accompagne `parentId` : le parent est signé, le changer oblige à re-signer
    retry: (id: string, change?: Partial<Pick<OutboxItem, 'parentId' | 'sig'>>) =>
      patch(id, { status: 'pending', error: undefined, ...change }),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    close: () => bc?.close(),
  }
}
```

```ts
//packages\chat\src\engine.ts
import type { Inbox } from './inbox'
import type { Outbox } from './outbox'
import type { Envelope, OutboxItem, SendResult } from './types'
import { MAX_BACKDATE_MS } from './limits'
import { sanitizeEnvelope } from './envelope'
import { signEnvelope, type Signer } from './signature'
import type { TransportTrace } from './trace'

export type TransportStatus = 'idle' | 'connecting' | 'connected' | 'closed'

// Un transport = un moyen de joindre des pairs sans serveur (hub LAN, BLE...).
// Même enveloppe pour tous : seul le transport change.
export interface ChatTransport {
  name: string
  start(): void
  stop(): void
  status(): TransportStatus
  failure?(): string | null
  // Messages plus anciens que le relais n'a pas pu joindre au dernier `welcome` (0 = historique complet)
  omitted?(): number
  send(env: Envelope): Promise<void>
  onReceive(cb: (env: Envelope) => void): () => void
  onStatus(cb: (s: TransportStatus) => void): () => void
  // Événements internes, pour l'inspecteur : informatifs, aucun comportement n'en dépend
  onTrace?(cb: (t: TransportTrace) => void): () => void
}

export type ChatSyncDeps = {
  userId: string
  userName?: string | null
  outbox: Outbox
  inbox: Inbox
  // Lève une exception si le réseau est KO (le message reste pending).
  // Retourne { error } pour un refus définitif (le message passe en failed).
  sendToServer: (item: OutboxItem) => Promise<SendResult>
  probe?: () => Promise<boolean>
  transports?: ChatTransport[]
  now?: () => Date
  newId?: () => string
  onChange?: () => void
  flushIntervalMs?: number
  sendTimeoutMs?: number
  // Appelé une fois par message confirmé par le serveur, après retrait de l'outbox.
  // C'est ici que l'app diffuse en temps réel et notifie. Best-effort : une erreur est ignorée.
  onSent?: (item: OutboxItem, data: unknown) => void | Promise<void>
  // Canaux acceptés depuis les pairs ET envoyés aux pairs (c'est la liste du `hello`).
  // Sans lui, tout canal est accepté : à fournir.
  acceptsChannel?: (channelId: string) => boolean
  // Signe les messages de l'utilisateur à leur création. Sans lui, `sig` reste null.
  // Une erreur du signeur fait échouer send() : mieux vaut ne rien mettre en file qu'un message
  // que le serveur refusera pour signature absente.
  sign?: Signer
}

export type ChatSync = ReturnType<typeof createChatSync>

// Erreurs d'un transport qui touchent la CONNEXION : la suite de la file échouerait de même,
// inutile d'insister. `rate_limited` : le transport a déjà épuisé ses renvois.
// Toute autre erreur (not_member, bad_content, channel_limit...) ne concerne que CE message :
// on passe au suivant.
const CONNECTION_ERRORS = new Set(['closed', 'stopped', 'not_connected', 'ack_timeout', 'rate_limited'])

export function createChatSync(deps: ChatSyncDeps) {
  const {
    userId,
    userName = null,
    outbox,
    inbox,
    sendToServer,
    probe,
    now = () => new Date(),
    newId = () => crypto.randomUUID(),
    onChange,
    flushIntervalMs = 15_000,
    sendTimeoutMs = 20_000,
    onSent,
    acceptsChannel,
    sign,
  } = deps

  const transports = [...(deps.transports ?? [])]
  let started = false
  let timer: ReturnType<typeof setInterval> | undefined
  const unsubs: (() => void)[] = []

  const toEnvelope = (i: OutboxItem): Envelope => ({
    v: 1,
    id: i.id,
    channelId: i.channelId,
    authorId: userId,
    authorName: userName,
    content: i.content,
    parentId: i.parentId,
    createdAt: i.createdAt,
    sig: i.sig ?? null,
  })

  async function pushTo(t: ChatTransport, items: OutboxItem[]) {
    for (const item of items) {
      // Hors des canaux annoncés au pair : il le refuserait (not_member), inutile de l'envoyer
      if (acceptsChannel && !acceptsChannel(item.channelId)) continue
      try {
        await t.send(toEnvelope(item))
      } catch (e) {
        const reason = e instanceof Error ? e.message : ''
        // Erreur inconnue : par prudence on s'arrête, comme pour une erreur de connexion
        if (!reason || CONNECTION_ERRORS.has(reason)) return
      }
    }
  }

  async function send({
    channelId,
    content,
    parentId = null,
  }: {
    channelId: string
    content: string
    parentId?: string | null
  }) {
    const text = content.trim()
    if (!text) return null
    const base = {
      id: newId(),
      channelId,
      content: text,
      parentId,
      createdAt: now().toISOString(),
    }
    // Signée AVANT la mise en file : l'outbox ne contient que des messages complets
    const sig = sign ? await signEnvelope(sign, { v: 1, authorId: userId, ...base }) : null
    const item = await outbox.add({ ...base, sig })
    void Promise.allSettled(
      transports.filter((t) => t.status() === 'connected').map((t) => pushTo(t, [item])),
    )
    void flush()
    return item
  }

  type FlushResult = { sent: number; failed: number; offline: boolean }
  let running: Promise<FlushResult> | null = null
  let again = false

  async function pass(): Promise<FlushResult> {
    let sent = 0
    let failed = 0
    const pending = (await outbox.list()).filter((i) => i.status === 'pending')
    if (pending.length === 0) return { sent, failed, offline: false }
    if (probe && !(await probe().catch(() => false))) return { sent, failed, offline: true }
    for (const item of pending) {
      let result: SendResult
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('sendToServer timeout')), sendTimeoutMs),
        )
        result = await Promise.race([sendToServer(item), timeoutPromise])
      } catch {
        return { sent, failed, offline: true }
      }
      if ('error' in result) {
        // Refus transitoire (ex. parent pas encore synchronisé) : on garde pending, jusqu'à la limite de date
        const expired = now().getTime() - Date.parse(item.createdAt) > MAX_BACKDATE_MS
        if (result.retryable && !expired) continue
        await outbox.markFailed(item.id, result.error)
        failed++
      } else {
        await outbox.remove(item.id)
        sent++
        const { data } = result
        if (onSent) void Promise.resolve().then(() => onSent(item, data)).catch(() => {})
      }
    }
    return { sent, failed, offline: false }
  }

  async function run(): Promise<FlushResult> {
    const total: FlushResult = { sent: 0, failed: 0, offline: false }
    do {
      again = false
      const r = await pass()
      total.sent += r.sent
      total.failed += r.failed
      total.offline = r.offline
      if (r.offline) break
    } while (again)
    if (total.sent || total.failed) onChange?.()
    return total
  }

  async function withFlushLock<T>(task: () => Promise<T>): Promise<T> {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (!locks) return task()
    return locks.request(`attendancy-chat-flush:${userId}`, () => task())
  }

  // Un seul envoi à la fois. Un appel pendant un envoi en cours rejoint la
  // même exécution, qui repasse une fois de plus pour les messages ajoutés entre-temps.
  function flush(): Promise<FlushResult> {
    if (running) {
      again = true
      return running
    }
    running = withFlushLock(run).finally(() => {
      running = null
    })
    return running
  }

  async function receive(raw: Envelope) {
    // Forme, tailles, identifiants : validation partagée avec le salon LAN (envelope.ts)
    const clean = sanitizeEnvelope(raw)
    if (!clean) return
    if (clean.authorId === userId) return
    if (acceptsChannel && !acceptsChannel(clean.channelId)) return
    if (await inbox.put(clean)) onChange?.()
  }

  async function resendPending(t: ChatTransport) {
    const pending = (await outbox.list()).filter((i) => i.status === 'pending')
    await pushTo(t, pending)
  }

  function start() {
    if (started) return
    started = true
    for (const t of transports) {
      unsubs.push(t.onReceive((env) => void receive(env)))
      unsubs.push(
        t.onStatus((s) => {
          if (s === 'connected') void resendPending(t)
        }),
      )
      t.start()
    }
    timer = setInterval(() => void flush(), flushIntervalMs)
    void inbox.purge().catch(() => {})
    void flush() // envoie ce qui attendait avant la fermeture de l'app
  }

  function stop() {
    if (!started) return
    started = false
    if (timer) {
      clearInterval(timer)
      timer = undefined
    }
    unsubs.splice(0).forEach((u) => u())
    transports.forEach((t) => t.stop())
  }

  function attach(t: ChatTransport) {
    const offs = [
      t.onReceive((env) => void receive(env)),
      t.onStatus((s) => {
        if (s === 'connected') void resendPending(t)
      }),
    ]
    if (!transports.includes(t)) transports.push(t)
    if (started) t.start()
    return () => {
      offs.forEach((off) => off())
      t.stop()
      const i = transports.indexOf(t)
      if (i >= 0) transports.splice(i, 1)
    }
  }

  // Le parent fait partie des champs signés : le changer invalide la signature, on la refait.
  async function resign(id: string, parentId: string | null) {
    if (!sign) return undefined
    const item = (await outbox.list()).find((i) => i.id === id)
    if (!item) return undefined
    return signEnvelope(sign, { ...toEnvelope(item), parentId })
  }

  return {
    send,
    flush,
    receive,
    start,
    stop,
    attach,
    retry: async (id: string, change?: { parentId: string | null }) => {
      const sig = change ? await resign(id, change.parentId) : undefined
      await outbox.retry(id, change ? { ...change, ...(sig ? { sig } : {}) } : undefined)
      return flush()
    },
    discard: (id: string) => outbox.remove(id),
    // À appeler avec les ids reçus du serveur : les copies "non vérifiées" disparaissent.
    confirm: (ids: string[]) => inbox.confirm(ids),
  }
}
```

```ts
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
```

```ts
//packages\chat\src\index.ts
export * from './types'
export * from './limits'
export * from './store'
export * from './outbox'
export * from './inbox'
export * from './merge'
export * from './engine'
export * from './pairing'
export * from './lan-transport'
export { createTauriWebSocketCtor } from './tauri-websocket'
export type { TauriConnection, TauriMessage, TauriWebSocketPlugin } from './tauri-websocket'
export { createLocalHostTransport } from './local-host-transport'
export type { HostBridge, LocalHostOptions } from './local-host-transport'
export type { WebSocketCtor } from './lan-transport'
export { sanitizeEnvelope } from './envelope'
export { signingPayload, signEnvelope, type SignedFields, type Signer } from './signature'
export type { TransportTrace } from './trace'
export { parseLanAddress, type LanAddress } from './lan-address'
export {
  createLanRoom,
  type JournalEntry,
  type LanRoom,
  type LanRoomState,
  type RoomEvent,
  type RoomMessage,
  type RoomStats,
} from './lan-room'
```

**Points à noter**
- `lan-room.ts` : `send` fait désormais un `await` avant le premier `commit`, donc l'affichage du message est retardé du temps de signature. C'est négligeable avec Ed25519.
- Rien n'est encore branché : `ChatSyncProvider` ne passe pas de `sign`, donc le comportement actuel est inchangé. Le câblage demande de décider où vit la clé privée (Rust/Tauri ou lib JS) et où le serveur trouve la clé publique d'un auteur.
- Pour l'Étape 3, le serveur devra reconstruire les mêmes octets que `signingPayload`. Il faudra donc soit importer ce module, soit en porter une copie testée contre les mêmes vecteurs.
- Je n'ai rien lancé : tu me diras si tu veux des tests Vitest pour `signingPayload` (ordre fixe, `parentId` nul, Unicode) et pour la re-signature au `retry`.