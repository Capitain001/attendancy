Étapes 1 et 2 livrées.

**Un changement par rapport au plan validé : l'identité du salon est toujours l'id d'appareil, jamais celui du compte.** Seul le nom vient du compte. Avec l'id du compte, deux appareils connectés au même compte se heurteraient à deux garde-fous :
- le relais refuse l'identité de l'hôte (`author_reserved`) ;
- le moteur ignore les messages dont l'auteur est « moi » (`authorId === userId`).

**Hypothèses non vérifiées :**
- Les tests sont en `vitest`.
- `ClientUser.name` existe (je l'ai lu avec un garde de type).
- `@/lib/utils` se résout depuis `apps/chat`, comme `@/modules/chat` dans ton `route.tsx`.
- `routeTree.gen.ts` se régénère au lancement de Vite pour la nouvelle route `/lan`.

## `packages/chat`

### `src/envelope.ts` (nouveau)

```ts
//packages\chat\src\envelope.ts
import type { Envelope } from './types'
import { MAX_CONTENT_LENGTH } from './limits'

// Validation d'une enveloppe venue d'un pair (relais LAN, hôte local) : NON FIABLE.
// Partagée par le moteur (outbox / serveur) et le salon LAN autonome.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (x: unknown): x is string => typeof x === 'string' && UUID.test(x)

// Rend une enveloppe reconstruite champ par champ (aucun champ inconnu d'un pair n'entre dans
// IndexedDB ni dans l'état), ou null si elle est invalide.
export function sanitizeEnvelope(raw: unknown): Envelope | null {
  const env = raw as Partial<Envelope> | null
  if (!env || typeof env !== 'object' || env.v !== 1) return null
  if (!isUuid(env.id) || !isUuid(env.channelId)) return null
  if (typeof env.authorId !== 'string' || !env.authorId || env.authorId.length > 64) return null
  if (typeof env.content !== 'string' || !env.content.trim()) return null
  if (Array.from(env.content).length > MAX_CONTENT_LENGTH) return null
  if (env.parentId != null && !isUuid(env.parentId)) return null
  if (typeof env.createdAt !== 'string' || Number.isNaN(Date.parse(env.createdAt))) return null

  return {
    v: 1,
    id: env.id,
    channelId: env.channelId,
    authorId: env.authorId,
    authorName: typeof env.authorName === 'string' ? env.authorName.slice(0, 100) : null,
    content: env.content,
    parentId: env.parentId ?? null,
    createdAt: env.createdAt,
    sig: typeof env.sig === 'string' ? env.sig : null,
  }
}
```

### `src/envelope.test.ts` (nouveau)

```ts
//packages\chat\src\envelope.test.ts
import { describe, expect, it } from 'vitest'
import { sanitizeEnvelope } from './envelope'
import { MAX_CONTENT_LENGTH } from './limits'

const ID = '11111111-1111-4111-8111-111111111111'
const CHANNEL = '22222222-2222-4222-8222-222222222222'

const valid = () => ({
  v: 1,
  id: ID,
  channelId: CHANNEL,
  authorId: 'a',
  content: 'salut',
  createdAt: '2026-11-28T10:00:00.000Z',
})

describe('sanitizeEnvelope', () => {
  it('reconstruit l\'enveloppe sans les champs inconnus', () => {
    const clean = sanitizeEnvelope({ ...valid(), intrus: 'x', authorName: 'Ada', sig: 's' })
    expect(clean).toEqual({
      v: 1,
      id: ID,
      channelId: CHANNEL,
      authorId: 'a',
      authorName: 'Ada',
      content: 'salut',
      parentId: null,
      createdAt: '2026-11-28T10:00:00.000Z',
      sig: 's',
    })
    expect(clean).not.toHaveProperty('intrus')
  })

  it('tronque le nom affiché à 100 caractères', () => {
    expect(sanitizeEnvelope({ ...valid(), authorName: 'n'.repeat(150) })?.authorName).toHaveLength(100)
  })

  it('refuse ce qui n\'est pas une enveloppe valide', () => {
    const bad: unknown[] = [
      null,
      'texte',
      { ...valid(), v: 2 },
      { ...valid(), id: 'pas-un-uuid' },
      { ...valid(), channelId: 'pas-un-uuid' },
      { ...valid(), authorId: '' },
      { ...valid(), authorId: 'a'.repeat(65) },
      { ...valid(), content: '   ' },
      { ...valid(), content: 'x'.repeat(MAX_CONTENT_LENGTH + 1) },
      { ...valid(), parentId: 'pas-un-uuid' },
      { ...valid(), createdAt: 'hier' },
    ]
    for (const raw of bad) expect(sanitizeEnvelope(raw)).toBeNull()
  })

  it('accepte un parent valide', () => {
    expect(sanitizeEnvelope({ ...valid(), parentId: CHANNEL })?.parentId).toBe(CHANNEL)
  })
})
```

### `src/trace.ts` (nouveau)

```ts
//packages\chat\src\trace.ts
// Événements internes d'un transport, pour l'inspecteur du salon LAN. Purement informatifs :
// aucun comportement n'en dépend. Durées en millisecondes.
export type TransportTrace =
  | { kind: 'connecting'; attempt: number }
  | { kind: 'welcome'; backlog: number; omitted: number; peers: number | null }
  | { kind: 'reject'; reason: string; id: string | null; retryAfter: number | null }
  | { kind: 'dropped'; cause: 'closed' | 'silence' }
  | { kind: 'reconnect'; attempt: number; delay: number }
  | { kind: 'fatal'; reason: string }
  | { kind: 'snapshot'; count: number }
  | { kind: 'resync' }
```

### `src/engine.ts` (complet)

```ts
///packages\chat\src\engine.ts
import type { Inbox } from './inbox'
import type { Outbox } from './outbox'
import type { Envelope, OutboxItem, SendResult } from './types'
import { MAX_BACKDATE_MS } from './limits'
import { sanitizeEnvelope } from './envelope'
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
    const item = await outbox.add({
      id: newId(),
      channelId,
      content: text,
      parentId,
      createdAt: now().toISOString(),
    })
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

  return {
    send,
    flush,
    receive,
    start,
    stop,
    attach,
    retry: async (id: string, change?: { parentId: string | null }) => {
      await outbox.retry(id, change)
      return flush()
    },
    discard: (id: string) => outbox.remove(id),
    // À appeler avec les ids reçus du serveur : les copies "non vérifiées" disparaissent.
    confirm: (ids: string[]) => inbox.confirm(ids),
  }
}
```

### `src/lan-transport.ts` (complet)

```ts
//packages\chat\src\lan-transport.ts
import type { ChatTransport, TransportStatus } from './engine'
import type { Envelope } from './types'
import type { TransportTrace } from './trace'

type WebSocketLike = {
  send(data: string): void
  close(): void
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onclose: ((ev: unknown) => void) | null
  onerror: ((ev: unknown) => void) | null
}
export type WebSocketCtor = new (url: string) => WebSocketLike

export type LanOptions = {
  url: string
  token: string
  userId: string
  name?: string
  channels: string[]
  known?: () => Promise<string[]>
  WebSocketImpl?: WebSocketCtor
  ackTimeoutMs?: number
  pingIntervalMs?: number
  // Plafond du délai conseillé par le relais avant de renvoyer un message refusé (défaut 5 s)
  maxRetryDelayMs?: number
  backoff?: { minMs: number; maxMs: number }
}

// Refus définitifs : se reconnecter ne changerait rien
const FATAL = new Set(['bad_token', 'not_member', 'bad_hello', 'author_reserved'])

// Refus `rate_limited` : le relais dit « plus tard ». On renvoie le même message après son délai,
// sans jamais croire un délai démesuré, et on abandonne après quelques essais.
const MAX_RATE_RETRIES = 5
const MAX_RETRY_DELAY_MS = 5_000
const DEFAULT_RETRY_MS = 500

// Nombre maximal d'ids connus envoyés au hello. Le relais refuse un hello trop gros (bad_hello,
// définitif) : au-delà du plafond, mieux vaut recevoir quelques doublons, que l'inbox ignore,
// qu'une panne permanente. On garde les derniers de la liste (les plus récents si elle est
// dans l'ordre d'arrivée).
const MAX_KNOWN_IDS = 500

type Pending = {
  resolve: () => void
  reject: (e: Error) => void
  timer: ReturnType<typeof setTimeout>
  frame: string
  attempts: number
}

export function createLanTransport(opts: LanOptions): ChatTransport {
  const Impl = opts.WebSocketImpl ?? (globalThis as { WebSocket?: WebSocketCtor }).WebSocket
  const ackTimeoutMs = opts.ackTimeoutMs ?? 5000
  const pingMs = opts.pingIntervalMs ?? 20_000
  const maxRetryDelayMs = opts.maxRetryDelayMs ?? MAX_RETRY_DELAY_MS
  const backoff = opts.backoff ?? { minMs: 500, maxMs: 15_000 }

  let ws: WebSocketLike | null = null
  let state: TransportStatus = 'idle'
  let stopped = true
  let fatal = false
  let failure: string | null = null
  let omitted = 0
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let pingTimer: ReturnType<typeof setInterval> | undefined
  let lastSeen = 0
  // Chaque start() ouvre une génération. Toute attente (known(), temporisation de reconnexion)
  // compare la génération qu'elle a capturée : sinon un stop() puis start() pendant l'attente
  // laisserait deux connexions ouvertes, dont une orpheline.
  let generation = 0

  const recvCbs = new Set<(e: Envelope) => void>()
  const statusCbs = new Set<(s: TransportStatus) => void>()
  const traceCbs = new Set<(t: TransportTrace) => void>()
  const acks = new Map<string, Pending>()

  const setState = (s: TransportStatus) => {
    if (state === s) return
    state = s
    statusCbs.forEach((cb) => cb(s))
  }

  // Informatif : l'inspecteur du salon LAN l'écoute, aucun comportement n'en dépend
  const trace = (t: TransportTrace) => traceCbs.forEach((cb) => cb(t))

  function settle(id: string, err?: Error) {
    const a = acks.get(id)
    if (!a) return
    clearTimeout(a.timer)
    acks.delete(id)
    err ? a.reject(err) : a.resolve()
  }

  function failAll(err: Error) {
    for (const id of [...acks.keys()]) settle(id, err)
  }

  // Le relais a refusé trop vite : même trame, après son délai (borné). false = on abandonne.
  function retryLater(id: string, hint: unknown) {
    const p = acks.get(id)
    if (!p || p.attempts >= MAX_RATE_RETRIES) return false
    p.attempts++
    clearTimeout(p.timer)
    const delay = Math.min(typeof hint === 'number' && hint > 0 ? hint : DEFAULT_RETRY_MS, maxRetryDelayMs)
    const gen = generation
    p.timer = setTimeout(() => {
      if (acks.get(id) !== p) return // déjà réglé (connexion perdue entre-temps)
      const sock = ws
      if (gen !== generation || state !== 'connected' || !sock) return settle(id, new Error('closed'))
      p.timer = setTimeout(() => settle(id, new Error('ack_timeout')), ackTimeoutMs)
      try {
        sock.send(p.frame)
      } catch {
        settle(id, new Error('closed'))
      }
    }, delay)
    return true
  }

  const stopPing = () => {
    clearInterval(pingTimer)
    pingTimer = undefined
  }

  // Fermeture traitée UNE fois, qu'elle vienne de onclose ou de la détection de silence.
  // Une socket remplacée ou arrêtée par stop() (ws !== sock) est ignorée.
  function dropped(sock: WebSocketLike, gen: number, cause: 'closed' | 'silence') {
    if (ws !== sock) return
    ws = null
    stopPing()
    failAll(new Error('closed'))
    trace({ kind: 'dropped', cause })
    if (stopped || fatal) return setState('closed')
    setState('connecting')
    const delay = Math.min(backoff.maxMs, backoff.minMs * 2 ** attempt++)
    trace({ kind: 'reconnect', attempt, delay })
    retryTimer = setTimeout(() => void connect(gen), delay)
  }

  function startPing(sock: WebSocketLike, gen: number) {
    stopPing()
    lastSeen = Date.now()
    pingTimer = setInterval(() => {
      if (ws !== sock) return stopPing()
      // Silence prolongé : on n'attend pas le close (qui peut tarder), on reconnecte
      if (Date.now() - lastSeen > pingMs * 2.5) {
        sock.onclose = null
        try {
          sock.close()
        } catch {
          /* déjà morte */
        }
        return dropped(sock, gen, 'silence')
      }
      try {
        sock.send('{"t":"ping"}')
      } catch {
        /* le prochain tour tranchera */
      }
    }, pingMs)
  }

  async function connect(gen: number) {
    if (stopped || gen !== generation) return
    if (!Impl) {
      failure = 'unsupported'
      fatal = true
      trace({ kind: 'fatal', reason: failure })
      return setState('closed')
    }
    setState('connecting')
    trace({ kind: 'connecting', attempt })
    const known = (opts.known ? await opts.known().catch(() => []) : []).slice(-MAX_KNOWN_IDS)
    // Après chaque attente : la génération, pas seulement `stopped`
    if (stopped || gen !== generation) return

    let sock: WebSocketLike
    try {
      sock = new Impl(opts.url)
    } catch {
      // Page https qui ouvre ws:// : le navigateur refuse tout de suite
      failure = 'insecure_context'
      fatal = true
      trace({ kind: 'fatal', reason: failure })
      return setState('closed')
    }
    ws = sock

    sock.onopen = () =>
      sock.send(
        JSON.stringify({
          t: 'hello',
          token: opts.token,
          userId: opts.userId,
          name: opts.name ?? null,
          channels: opts.channels,
          known,
        }),
      )

    sock.onmessage = (ev) => {
      lastSeen = Date.now() // toute trame prouve que le relais est vivant
      let f: { t?: string; [k: string]: unknown }
      try {
        f = JSON.parse(String(ev.data))
      } catch {
        return
      }
      if (f.t === 'welcome') {
        attempt = 0
        omitted = typeof f.omitted === 'number' && f.omitted > 0 ? f.omitted : 0
        const backlog = (f.backlog as Envelope[] | undefined) ?? []
        trace({
          kind: 'welcome',
          backlog: backlog.length,
          omitted,
          peers: typeof f.peers === 'number' ? f.peers : null,
        })
        startPing(sock, gen)
        for (const env of backlog) recvCbs.forEach((cb) => cb(env))
        setState('connected')
      } else if (f.t === 'msg') {
        recvCbs.forEach((cb) => cb(f.env as Envelope))
      } else if (f.t === 'ack') {
        settle(String(f.id))
      } else if (f.t === 'reject') {
        trace({
          kind: 'reject',
          reason: String(f.reason),
          id: f.id ? String(f.id) : null,
          retryAfter: typeof f.retryAfterMs === 'number' ? f.retryAfterMs : null,
        })
        if (f.id) {
          const id = String(f.id)
          if (f.reason === 'rate_limited' && retryLater(id, f.retryAfterMs)) return
          settle(id, new Error(String(f.reason)))
        } else if (FATAL.has(String(f.reason))) {
          // Un rejet sans id ne ferme que s'il est fatal : un simple « bad_frame » ne doit pas
          // provoquer une boucle de reconnexion
          fatal = true
          failure = String(f.reason)
          trace({ kind: 'fatal', reason: failure })
          sock.close()
        }
      }
    }

    sock.onerror = () => {}
    sock.onclose = () => dropped(sock, gen, 'closed')
  }

  return {
    name: 'lan',
    status: () => state,
    failure: () => failure,
    omitted: () => omitted,
    start() {
      if (!stopped) return
      stopped = false
      fatal = false
      failure = null
      omitted = 0
      attempt = 0
      generation++
      void connect(generation)
    },
    stop() {
      stopped = true
      omitted = 0
      generation++
      clearTimeout(retryTimer)
      stopPing()
      const sock = ws
      ws = null
      sock?.close()
      failAll(new Error('stopped'))
      setState('closed')
    },
    send(env) {
      const sock = ws
      if (state !== 'connected' || !sock) return Promise.reject(new Error('not_connected'))
      return new Promise<void>((resolve, reject) => {
        const frame = JSON.stringify({ t: 'msg', env })
        const timer = setTimeout(() => settle(env.id, new Error('ack_timeout')), ackTimeoutMs)
        acks.set(env.id, { resolve, reject, timer, frame, attempts: 0 })
        sock.send(frame)
      })
    },
    onReceive(cb) {
      recvCbs.add(cb)
      return () => void recvCbs.delete(cb)
    },
    onStatus(cb) {
      statusCbs.add(cb)
      return () => void statusCbs.delete(cb)
    },
    onTrace(cb) {
      traceCbs.add(cb)
      return () => void traceCbs.delete(cb)
    },
  }
}
```

### `src/local-host-transport.ts` (complet)

```ts
//packages\chat\src\local-host-transport.ts
import type { ChatTransport, TransportStatus } from './engine'
import type { Envelope } from './types'
import type { TransportTrace } from './trace'

// Transport de l'utilisateur qui HÉBERGE le relais (même processus) : ses messages passent par
// le pont natif (post_as_host) au lieu d'une socket, et il reçoit ce que disent les autres.
// Le pont est une petite interface : Tauri l'implémente, un faux dans les tests.

export interface HostBridge {
  /** Publie un message de l'hôte. true = nouveau, false = déjà connu. Rejette avec la raison du refus. */
  post(env: Envelope): Promise<boolean>
  /** Messages acceptés depuis le réseau (jamais ceux de l'hôte). */
  onMessage(cb: (env: Envelope) => void): () => void
  /** Tout ce que le relais garde. */
  snapshot(): Promise<Envelope[]>
  /** Le récepteur a pris du retard (Lagged) : des messages ont été perdus, relire l'instantané. */
  onResync(cb: () => void): () => void
}

export type LocalHostOptions = {
  /** Identité de l'hôte : ses propres messages ne lui sont pas renvoyés. */
  hostUserId: string
}

// Raison d'un rejet du pont : Error('not_member'), { code: 'not_member' } (erreur Tauri
// sérialisée) ou simple chaîne. Chaîne vide si inconnue : le moteur s'arrête alors par prudence.
function reasonOf(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  if (e && typeof e === 'object' && 'code' in e) return String((e as { code: unknown }).code)
  return ''
}

export function createLocalHostTransport(bridge: HostBridge, opts: LocalHostOptions): ChatTransport {
  let state: TransportStatus = 'idle'
  let stopped = true
  let failure: string | null = null
  // Chaque start() ouvre une génération : un instantané en vol après stop() ne livre rien
  let generation = 0
  let syncing = false
  let resyncQueued = false
  const offs: (() => void)[] = []

  const recvCbs = new Set<(e: Envelope) => void>()
  const statusCbs = new Set<(s: TransportStatus) => void>()
  const traceCbs = new Set<(t: TransportTrace) => void>()

  const setState = (s: TransportStatus) => {
    if (state === s) return
    state = s
    statusCbs.forEach((cb) => cb(s))
  }

  // Informatif : l'inspecteur du salon LAN l'écoute, aucun comportement n'en dépend
  const trace = (t: TransportTrace) => traceCbs.forEach((cb) => cb(t))

  // Les messages de l'hôte sont les siens : inutile de les lui renvoyer
  const deliver = (env: Envelope) => {
    if (env.authorId === opts.hostUserId) return
    recvCbs.forEach((cb) => cb(env))
  }

  // Relit tout ce que garde le relais ; les doublons sont écartés par l'inbox
  async function catchUp(gen: number) {
    const all = await bridge.snapshot()
    if (gen !== generation) return
    all.forEach(deliver)
    trace({ kind: 'snapshot', count: all.length })
  }

  // Plusieurs `Lagged` d'affilée : une seule relecture en cours, une de plus au plus
  async function resync(gen: number) {
    trace({ kind: 'resync' })
    if (syncing) {
      resyncQueued = true
      return
    }
    syncing = true
    try {
      do {
        resyncQueued = false
        await catchUp(gen).catch(() => {}) // le prochain Lagged réessaiera
      } while (resyncQueued && gen === generation)
    } finally {
      syncing = false
    }
  }

  return {
    name: 'local',
    status: () => state,
    failure: () => failure,
    omitted: () => 0, // l'hôte lit l'instantané complet : jamais d'historique omis
    start() {
      if (!stopped) return
      stopped = false
      failure = null
      generation++
      const gen = generation
      setState('connecting')
      trace({ kind: 'connecting', attempt: 0 })

      // Abonnement AVANT la lecture de l'instantané : un message arrivé entre les deux
      // serait sinon perdu.
      offs.push(bridge.onMessage(deliver), bridge.onResync(() => void resync(gen)))

      // L'instantané est livré AVANT « connected » (comme le backlog d'un welcome) : le moteur
      // renvoie l'outbox à ce statut, après avoir reçu l'historique.
      void catchUp(gen)
        .then(() => {
          if (gen === generation) setState('connected')
        })
        .catch((e) => {
          if (gen !== generation) return
          failure = reasonOf(e) || 'snapshot_failed'
          trace({ kind: 'fatal', reason: failure })
          stopped = true
          offs.splice(0).forEach((off) => off())
          setState('closed')
        })
    },
    stop() {
      stopped = true
      generation++
      syncing = false
      resyncQueued = false
      offs.splice(0).forEach((off) => off())
      setState('closed')
    },
    async send(env) {
      if (state !== 'connected') throw new Error('not_connected')
      try {
        await bridge.post(env) // true ou false (doublon) : dans les deux cas le message est connu
      } catch (e) {
        const reason = reasonOf(e)
        // Relais arrêté : c'est la connexion qui est perdue, pas ce message
        if (reason === 'NotRunning') {
          setState('closed')
          throw new Error('closed')
        }
        // Autre refus (not_member, bad_content, channel_limit...) : ne concerne que CE message,
        // le moteur passe au suivant
        throw new Error(reason)
      }
    },
    onReceive(cb) {
      recvCbs.add(cb)
      return () => void recvCbs.delete(cb)
    },
    onStatus(cb) {
      statusCbs.add(cb)
      return () => void statusCbs.delete(cb)
    },
    onTrace(cb) {
      traceCbs.add(cb)
      return () => void traceCbs.delete(cb)
    },
  }
}
```

### `src/lan-address.ts` (nouveau)

```ts
//packages\chat\src\lan-address.ts
// Saisie manuelle de l'adresse d'un salon : « 192.168.1.20 » ou « 192.168.1.20:47800 ».
// Seules les adresses locales sont acceptées (même ensemble que le lien d'appairage : 10/8,
// 172.16/12, 192.168/16, 169.254/16) : jamais de connexion vers un hôte quelconque.

export type LanAddress = { host: string; port: number; url: string }

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
const PORT = /^\d{1,5}$/

function isLocal([a, b]: number[]): boolean {
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

export function parseLanAddress(input: string, defaultPort: number): LanAddress | null {
  const text = input.trim().replace(/^ws:\/\//i, '').replace(/\/+$/, '')
  const [rawHost, rawPort, ...rest] = text.split(':')
  if (rest.length > 0 || !rawHost) return null

  const match = IPV4.exec(rawHost)
  if (!match) return null
  const octets = match.slice(1).map(Number)
  if (octets.some((o) => o > 255) || !isLocal(octets)) return null

  let port = defaultPort
  if (rawPort !== undefined) {
    if (!PORT.test(rawPort)) return null
    port = Number(rawPort)
  }
  if (port < 1 || port > 65535) return null

  const host = octets.join('.')
  return { host, port, url: `ws://${host}:${port}` }
}
```

### `src/lan-address.test.ts` (nouveau)

```ts
//packages\chat\src\lan-address.test.ts
import { describe, expect, it } from 'vitest'
import { parseLanAddress } from './lan-address'

describe('parseLanAddress', () => {
  it('utilise le port par défaut sans port saisi', () => {
    expect(parseLanAddress('192.168.1.20', 47800)).toEqual({
      host: '192.168.1.20',
      port: 47800,
      url: 'ws://192.168.1.20:47800',
    })
  })

  it('lit le port saisi, les espaces et le préfixe ws://', () => {
    expect(parseLanAddress('  ws://10.0.0.5:5000/ ', 47800)?.url).toBe('ws://10.0.0.5:5000')
  })

  it('accepte les quatre plages locales et refuse leurs voisines', () => {
    const ok = ['10.1.2.3', '172.16.0.1', '172.31.255.254', '192.168.0.1', '169.254.1.1']
    const ko = ['172.15.0.1', '172.32.0.1', '192.169.0.1', '8.8.8.8', '127.0.0.1', '100.64.0.1']
    for (const ip of ok) expect(parseLanAddress(ip, 1)).not.toBeNull()
    for (const ip of ko) expect(parseLanAddress(ip, 1)).toBeNull()
  })

  it('refuse les saisies invalides', () => {
    const bad = ['', 'localhost', 'exemple.com', '192.168.1', '192.168.1.256', '192.168.1.20:', '192.168.1.20:abc', '192.168.1.20:0', '192.168.1.20:70000', '192.168.1.20:1:2']
    for (const input of bad) expect(parseLanAddress(input, 47800), input).toBeNull()
  })

  it('normalise les zéros de tête', () => {
    expect(parseLanAddress('192.168.001.020', 47800)?.host).toBe('192.168.1.20')
  })
})
```

### `src/lan-room.ts` (nouveau)

```ts
//packages\chat\src\lan-room.ts
import type { ChatTransport, TransportStatus } from './engine'
import { sanitizeEnvelope } from './envelope'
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
    }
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

### `src/lan-room.test.ts` (nouveau)

```ts
//packages\chat\src\lan-room.test.ts
import { describe, expect, it } from 'vitest'
import type { ChatTransport, TransportStatus } from './engine'
import { createLanRoom } from './lan-room'
import type { TransportTrace } from './trace'
import type { Envelope } from './types'

const ROOM = '33333333-3333-4333-8333-333333333333'
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const peerEnv = (n: number, extra: Partial<Envelope> = {}): Envelope => ({
  v: 1,
  id: uuid(n),
  channelId: ROOM,
  authorId: 'autre',
  authorName: 'Ada',
  content: `message ${n}`,
  parentId: null,
  createdAt: '2026-11-28T10:00:00.000Z',
  ...extra,
})

function fakeTransport() {
  const recv = new Set<(e: Envelope) => void>()
  const statusCbs = new Set<(s: TransportStatus) => void>()
  const traceCbs = new Set<(t: TransportTrace) => void>()
  const h = {
    status: 'idle' as TransportStatus,
    failure: null as string | null,
    omitted: 0,
    started: 0,
    stopped: 0,
    sent: [] as Envelope[],
    sendImpl: async (_env: Envelope): Promise<void> => {},
    setStatus(s: TransportStatus) {
      h.status = s
      statusCbs.forEach((cb) => cb(s))
    },
    receive: (e: Envelope) => recv.forEach((cb) => cb(e)),
    trace: (t: TransportTrace) => traceCbs.forEach((cb) => cb(t)),
  }
  const transport: ChatTransport = {
    name: 'fake',
    start: () => void h.started++,
    stop: () => {
      h.stopped++
      h.setStatus('closed')
    },
    status: () => h.status,
    failure: () => h.failure,
    omitted: () => h.omitted,
    send: (env) => {
      h.sent.push(env)
      return h.sendImpl(env)
    },
    onReceive: (cb) => (recv.add(cb), () => void recv.delete(cb)),
    onStatus: (cb) => (statusCbs.add(cb), () => void statusCbs.delete(cb)),
    onTrace: (cb) => (traceCbs.add(cb), () => void traceCbs.delete(cb)),
  }
  return { h, transport }
}

function setup(extra: { maxMessages?: number; maxJournal?: number } = {}) {
  const { h, transport } = fakeTransport()
  let clock = 1_800_000_000_000
  let counter = 100
  const room = createLanRoom({
    userId: 'moi',
    userName: 'Moi',
    roomId: ROOM,
    transport,
    now: () => new Date(clock),
    newId: () => uuid(counter++),
    ...extra,
  })
  room.start()
  return { h, room, advance: (ms: number) => void (clock += ms) }
}

describe('salon LAN', () => {
  it('affiche les messages des pairs', () => {
    const { h, room } = setup()
    h.receive(peerEnv(1))
    const [m] = room.getState().messages
    expect(m).toMatchObject({ id: uuid(1), content: 'message 1', own: false, status: 'received', authorName: 'Ada' })
    expect(room.getState().stats.received).toBe(1)
  })

  it('ignore invalides, hors salon, de soi-même et doublons', () => {
    const { h, room } = setup()
    h.receive(peerEnv(1, { content: '   ' }))
    h.receive(peerEnv(2, { channelId: uuid(999) }))
    h.receive(peerEnv(3, { authorId: 'moi' }))
    h.receive(peerEnv(4))
    h.receive(peerEnv(4))
    expect(room.getState().messages.map((m) => m.id)).toEqual([uuid(4)])
  })

  it('envoi réussi : en cours puis confirmé, avec la latence mesurée', async () => {
    const { h, room, advance } = setup()
    h.sendImpl = async () => advance(42)
    const sending = room.send('  bonjour ')
    expect(room.getState().messages[0]).toMatchObject({ content: 'bonjour', own: true, status: 'sending' })
    await sending
    const state = room.getState()
    expect(state.messages[0].status).toBe('sent')
    expect(state.stats).toMatchObject({ sent: 1, failed: 0, ackLatency: { last: 42, average: 42 } })
    expect(h.sent[0]).toMatchObject({ v: 1, channelId: ROOM, authorId: 'moi', authorName: 'Moi', content: 'bonjour' })
  })

  it('envoi refusé : la raison est gardée, le renvoi réutilise la même enveloppe', async () => {
    const { h, room } = setup()
    h.sendImpl = async () => {
      throw new Error('not_connected')
    }
    await room.send('x')
    expect(room.getState().messages[0]).toMatchObject({ status: 'failed', reason: 'not_connected' })
    expect(room.getState().stats.failed).toBe(1)

    h.sendImpl = async () => {}
    await room.retry(room.getState().messages[0].id)
    expect(room.getState().messages[0]).toMatchObject({ status: 'sent', reason: null })
    expect(h.sent).toHaveLength(2)
    expect(h.sent[1]).toEqual(h.sent[0])
  })

  it('un message vide n\'est pas envoyé, et un message non refusé ne se renvoie pas', async () => {
    const { h, room } = setup()
    await room.send('   ')
    expect(h.sent).toHaveLength(0)
    await room.send('ok')
    await room.retry(room.getState().messages[0].id)
    expect(h.sent).toHaveLength(1)
  })

  it('suit le statut, l\'échec et l\'historique omis du transport', () => {
    const { h, room } = setup()
    h.omitted = 3
    h.setStatus('connected')
    expect(room.getState()).toMatchObject({ status: 'connected', omitted: 3, failure: null })
    h.failure = 'bad_token'
    h.setStatus('closed')
    expect(room.getState()).toMatchObject({ status: 'closed', failure: 'bad_token' })
  })

  it('journalise statut, traces du transport et confirmations, dans la limite fixée', async () => {
    const { h, room } = setup({ maxJournal: 3 })
    h.setStatus('connecting')
    h.trace({ kind: 'welcome', backlog: 2, omitted: 0, peers: 1 })
    h.setStatus('connected')
    await room.send('x')
    const kinds = room.getState().journal.map((j) => j.event.kind)
    expect(kinds).toEqual(['welcome', 'status', 'ack'])
  })

  it('annonce les ids reçus ET envoyés', async () => {
    const { h, room } = setup()
    h.receive(peerEnv(1))
    await room.send('x')
    expect(room.knownIds()).toEqual([uuid(1), uuid(100)])
  })

  it('borne le nombre de messages gardés', () => {
    const { h, room } = setup({ maxMessages: 2 })
    ;[1, 2, 3].forEach((n) => h.receive(peerEnv(n)))
    expect(room.getState().messages.map((m) => m.id)).toEqual([uuid(2), uuid(3)])
    expect(room.knownIds()).not.toContain(uuid(1))
  })

  it('stop arrête le transport, enregistre « closed » puis se désabonne', () => {
    const { h, room } = setup()
    h.setStatus('connected')
    room.stop()
    expect(h.stopped).toBe(1)
    expect(room.getState().status).toBe('closed')
    h.receive(peerEnv(1))
    expect(room.getState().messages).toHaveLength(0)
  })

  it('l\'état ne change de référence que lorsqu\'il change', () => {
    const { h, room } = setup()
    const before = room.getState()
    expect(room.getState()).toBe(before)
    h.receive(peerEnv(1))
    expect(room.getState()).not.toBe(before)
  })
})
```

### `src/lan-transport.trace.test.ts` (nouveau)

```ts
//packages\chat\src\lan-transport.trace.test.ts
import { describe, expect, it } from 'vitest'
import { createLanTransport, type WebSocketCtor } from './lan-transport'
import type { TransportTrace } from './trace'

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
    const first = FakeSocket.all[0]
    first.onopen?.({})
    first.frame({ t: 'welcome', backlog: [{}, {}], peers: 3, omitted: 1 })
    first.frame({ t: 'reject', id: 'm1', reason: 'not_member' })
    first.onclose?.({})
    await wait(30)

    const second = FakeSocket.all[1]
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
```

### `src/local-host-transport.trace.test.ts` (nouveau)

```ts
//packages\chat\src\local-host-transport.trace.test.ts
import { describe, expect, it } from 'vitest'
import { createLocalHostTransport, type HostBridge } from './local-host-transport'
import type { TransportTrace } from './trace'
import type { Envelope } from './types'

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
```

### `src/index.ts` : lignes à ajouter

```ts
export { sanitizeEnvelope } from './envelope'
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

## `packages/auth/src/index.ts` : une ligne à ajouter

```ts
export { getDeviceId } from "./device-id";
```

## Rust : peuplement des pairs côté hôte

### `crates/chat/relay/src/host.rs` : méthode à ajouter dans `impl HostService`, après `snapshot`

```rust
    /// Nombre d'appareils connectés au relais. L'hôte n'est pas un client : il passe par
    /// l'API locale et n'est pas compté.
    pub fn peer_count(&self) -> Result<usize, HostError> {
        self.with(|h| h.peer_count())
    }
```

### `crates/chat/relay/tests/host.rs` : test à ajouter à la fin

```rust
#[tokio::test]
async fn peer_count_compte_les_clients_connectes() {
    let host = HostService::new();
    assert_eq!(host.peer_count().unwrap_err().code(), "NotRunning");

    let run = host.start(opts()).await.unwrap();
    assert_eq!(host.peer_count().unwrap(), 0);

    let a = join(&run, "a", &["c1"]).await;
    assert_eq!(host.peer_count().unwrap(), 1);

    // La place est rendue quand le relais voit la fermeture
    drop(a);
    for _ in 0..40 {
        if host.peer_count().unwrap() == 0 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert_eq!(host.peer_count().unwrap(), 0);
    host.stop().await;
}
```

### `apps/chat/src-tauri/src/lan.rs` : commande à ajouter, avant `#[cfg(test)]`

```rust
/// Appareils connectés au relais (l'hôte lui-même n'est pas un client). Lecture ponctuelle :
/// le relais ne diffuse pas ce nombre.
#[tauri::command]
pub fn lan_host_peers(state: State<'_, LanState>) -> Result<usize, LanError> {
    Ok(state.service.peer_count()?)
}
```

### `apps/chat/src-tauri/src/lib.rs` (complet)

```rust
//apps\chat\src-tauri\src\lib.rs
mod lan;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Client WebSocket natif du LAN (adaptateur createTauriWebSocketCtor côté interface)
        .plugin(tauri_plugin_websocket::init())
        .manage(lan::LanState::default())
        .invoke_handler(tauri::generate_handler![
            lan::lan_host_start,
            lan::lan_host_stop,
            lan::lan_host_current,
            lan::lan_host_post,
            lan::lan_host_snapshot,
            lan::lan_host_peers,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
```

## `apps/chat/src`

### `native/host.ts` : export à ajouter à la fin

```ts
// Nombre d'appareils connectés au relais (l'hôte n'est pas un client). Lecture ponctuelle :
// le relais ne diffuse pas ce nombre.
export const tauriHostPeers = () => invoke<number>('lan_host_peers')
```

### `lan/constants.ts` (nouveau)

```ts
//apps\chat\src\lan\constants.ts
// Salon LAN public : une seule room, ouverte à tout appareil du réseau qui connaît l'adresse
// de l'hôte. Valeurs fixes : ni lien, ni jeton à échanger. L'identité des participants reste
// DÉCLARÉE (non vérifiée), comme partout dans le LAN.

// UUID : le relais et la validation des enveloppes l'exigent
export const ROOM_ID = '6f1c0f8e-5a2d-4c7b-9a3e-2d8b7e4f1a90'
export const ROOM_TOKEN = 'lan-public-room'
// Identifie le relais du salon : distingue un relais ouvert ici d'une séance ouverte depuis /local
export const ROOM_SESSION_ID = 'b3d6a1c2-7e49-4f05-8a1b-5c9e0d2f6a37'
// Port fixe : l'invité n'a que l'adresse à saisir
export const ROOM_PORT = 47800
```

### `lan/local-prefs.ts` (nouveau)

```ts
//apps\chat\src\lan\local-prefs.ts
import { getDeviceId } from '@attendancy/auth'

// Préférences locales du salon LAN : nom affiché et dernière adresse rejointe. Accès à
// localStorage protégé : indisponible, on retombe sur les valeurs par défaut.

const NAME_KEY = 'attendancy-lan-name'
const ADDRESS_KEY = 'attendancy-lan-last-address'
const MAX_NAME = 100

// Identité DÉCLARÉE du salon : toujours l'id d'APPAREIL, jamais celui du compte. Avec l'id du
// compte, deux appareils connectés au même compte se heurteraient à `author_reserved` (relais)
// et s'ignoreraient mutuellement (le moteur écarte les messages dont l'auteur est « moi »).
export type LanIdentity = { id: string; name: string }

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* indisponible */
  }
}

// Nom proposé : celui déjà choisi sur cet appareil, sinon celui du compte, sinon l'id raccourci
export function initialName(accountName: string | null | undefined): string {
  return read(NAME_KEY)?.trim() || accountName?.trim() || `Appareil ${getDeviceId().slice(0, 4)}`
}

export function resolveIdentity(name: string): LanIdentity {
  const id = getDeviceId()
  const clean = name.trim().slice(0, MAX_NAME) || `Appareil ${id.slice(0, 4)}`
  write(NAME_KEY, clean)
  return { id, name: clean }
}

export const readLastAddress = () => read(ADDRESS_KEY)
export const storeLastAddress = (address: string) => write(ADDRESS_KEY, address.trim())
```

### `lan/session.ts` (nouveau)

```ts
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
import { tauriHostBridge, tauriHostPeers, tauriHub } from '../native/host'
import { ROOM_ID, ROOM_PORT, ROOM_SESSION_ID, ROOM_TOKEN } from './constants'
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
}

const IDLE: LanSessionState = {
  phase: 'idle',
  role: null,
  room: null,
  problem: null,
  hosting: null,
  target: null,
  foreignRelay: false,
}

// Héberger demande le relais natif, et un appareil mobile ne peut pas le garder ouvert en
// arrière-plan (hors périmètre) : seul « Rejoindre » y est proposé.
export const canHost = isTauri() && !/Android|iPhone|iPad/i.test(navigator.userAgent)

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

// Erreur de la couche native ({ code, message }) ou exception quelconque
function describeProblem(e: unknown): LanProblem {
  if (e && typeof e === 'object' && 'code' in e) {
    const { code, message } = e as { code: unknown; message?: unknown }
    return { code: String(code), message: typeof message === 'string' ? message : String(code) }
  }
  return { code: 'error', message: e instanceof Error ? e.message : String(e) }
}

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
  if (!canHost) {
    set({ problem: { code: 'desktop_only', message: "Héberger un salon n'est possible que sur l'application de bureau." } })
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
    // Relais du salon déjà ouvert (rechargement de l'interface) : on le reprend sans le relancer
    const info =
      current ??
      (await tauriHub.start({
        token: ROOM_TOKEN,
        sessionId: ROOM_SESSION_ID,
        port: ROOM_PORT,
        hostUserId: identity.id,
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
  set({ phase: 'idle', role: null, room: null, hosting: null, target: null })
  // Fermer le salon d'un hôte ferme son relais ; quitter en invité ne touche à rien d'autre
  if (role === 'host') await tauriHub.stop().catch(() => {})
}

// À l'ouverture de la page : reprend le relais du salon s'il tourne déjà, ou signale qu'une
// séance /local occupe le relais
async function inspectRelay(identity: LanIdentity) {
  if (!canHost || state.phase !== 'idle') return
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
  send: (text: string) => state.room?.send(text),
  retry: (id: string) => state.room?.retry(id),
}
```

### `lan/useLan.ts` (nouveau)

```ts
//apps\chat\src\lan\useLan.ts
import { useCallback, useSyncExternalStore } from 'react'
import type { LanRoom, LanRoomState } from '@attendancy/chat'
import { getSession, subscribeSession } from './session'

export const useLanSession = () => useSyncExternalStore(subscribeSession, getSession)

// État du salon : null sans salon ouvert. Les fonctions passées à useSyncExternalStore sont
// stables tant que le salon ne change pas.
export function useRoomState(room: LanRoom | null): LanRoomState | null {
  const subscribe = useCallback((cb: () => void) => (room ? room.subscribe(cb) : () => {}), [room])
  const snapshot = useCallback(() => (room ? room.getState() : null), [room])
  return useSyncExternalStore(subscribe, snapshot)
}
```

### `lan/format.ts` (nouveau)

```ts
//apps\chat\src\lan\format.ts
import type { RoomEvent } from '@attendancy/chat'

// Textes de l'inspecteur. Durées en millisecondes.

const REASONS: Record<string, string> = {
  bad_token: 'jeton refusé',
  not_member: 'accès refusé à ce salon',
  bad_hello: 'présentation invalide',
  author_reserved: "identité réservée à l'hôte",
  author_mismatch: "auteur différent de l'identité annoncée",
  bad_content: 'contenu vide ou trop long',
  bad_frame: 'trame inconnue',
  bad_version: 'version de protocole inconnue',
  bad_id: 'identifiant invalide',
  bad_channel: 'canal invalide',
  channel_limit: 'trop de canaux ouverts',
  rate_limited: 'trop de messages à la suite',
  not_connected: 'non connecté',
  closed: 'connexion fermée',
  stopped: 'connexion arrêtée',
  ack_timeout: 'pas de réponse du relais',
  unsupported: 'WebSocket indisponible',
  insecure_context: 'page sécurisée : ws:// bloqué',
  NotRunning: 'relais arrêté',
  unknown: 'cause inconnue',
}

// Code inconnu : affiché tel quel plutôt que masqué
export const reasonLabel = (reason: string) => REASONS[reason] ?? reason

const STATUSES = { idle: 'inactif', connecting: 'connexion', connected: 'connecté', closed: 'fermé' } as const

export type EventLine = { mark: string; text: string }

// La marque dit la gravité sans dépendre de la couleur : · information, ! à surveiller, ✕ échec
export function describeEvent(event: RoomEvent): EventLine {
  switch (event.kind) {
    case 'status':
      return {
        mark: event.failure ? '✕' : '·',
        text: `État : ${STATUSES[event.status]}${event.failure ? ` (${reasonLabel(event.failure)})` : ''}`,
      }
    case 'connecting':
      return { mark: '·', text: event.attempt === 0 ? 'Connexion…' : `Nouvelle tentative (${event.attempt})` }
    case 'welcome': {
      const omitted = event.omitted > 0 ? `, ${event.omitted} plus ancien(s) non reçu(s)` : ''
      const peers = event.peers !== null ? `, ${event.peers} appareil(s) connecté(s)` : ''
      return { mark: '·', text: `Bienvenue : ${event.backlog} message(s) rattrapé(s)${omitted}${peers}` }
    }
    case 'reject': {
      const retry = event.retryAfter !== null ? `, réessayer dans ${event.retryAfter} ms` : ''
      return { mark: '!', text: `Refus du relais : ${reasonLabel(event.reason)}${retry}` }
    }
    case 'dropped':
      return {
        mark: '!',
        text: event.cause === 'silence' ? 'Relais silencieux : connexion abandonnée' : 'Connexion perdue',
      }
    case 'reconnect':
      return { mark: '·', text: `Reconnexion n°${event.attempt} dans ${event.delay} ms` }
    case 'fatal':
      return { mark: '✕', text: `Refus définitif : ${reasonLabel(event.reason)}` }
    case 'snapshot':
      return { mark: '·', text: `Historique du relais lu : ${event.count} message(s)` }
    case 'resync':
      return { mark: '!', text: 'Retard rattrapé : relecture de l\'historique' }
    case 'ack':
      return { mark: '·', text: `Message confirmé en ${event.latency} ms` }
    case 'failed':
      return { mark: '✕', text: `Message refusé : ${reasonLabel(event.reason)}` }
  }
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const formatLatency = (latency: number | null) => (latency === null ? '–' : `${latency} ms`)
```

### `lan/format.test.ts` (nouveau)

```ts
//apps\chat\src\lan\format.test.ts
import { describe, expect, it } from 'vitest'
import { describeEvent, formatLatency, reasonLabel } from './format'

describe('inspecteur : textes', () => {
  it('traduit les codes connus et affiche les autres tels quels', () => {
    expect(reasonLabel('not_member')).toBe('accès refusé à ce salon')
    expect(reasonLabel('code_inedit')).toBe('code_inedit')
  })

  it('décrit chaque événement avec une marque de gravité', () => {
    expect(describeEvent({ kind: 'connecting', attempt: 0 })).toEqual({ mark: '·', text: 'Connexion…' })
    expect(describeEvent({ kind: 'connecting', attempt: 2 }).text).toBe('Nouvelle tentative (2)')
    expect(describeEvent({ kind: 'welcome', backlog: 3, omitted: 2, peers: 4 }).text).toBe(
      'Bienvenue : 3 message(s) rattrapé(s), 2 plus ancien(s) non reçu(s), 4 appareil(s) connecté(s)',
    )
    expect(describeEvent({ kind: 'welcome', backlog: 0, omitted: 0, peers: null }).text).toBe(
      'Bienvenue : 0 message(s) rattrapé(s)',
    )
    expect(describeEvent({ kind: 'reject', reason: 'rate_limited', id: 'm', retryAfter: 500 })).toEqual({
      mark: '!',
      text: 'Refus du relais : trop de messages à la suite, réessayer dans 500 ms',
    })
    expect(describeEvent({ kind: 'dropped', cause: 'silence' }).text).toBe('Relais silencieux : connexion abandonnée')
    expect(describeEvent({ kind: 'dropped', cause: 'closed' }).text).toBe('Connexion perdue')
    expect(describeEvent({ kind: 'reconnect', attempt: 1, delay: 500 }).text).toBe('Reconnexion n°1 dans 500 ms')
    expect(describeEvent({ kind: 'fatal', reason: 'bad_token' })).toEqual({ mark: '✕', text: 'Refus définitif : jeton refusé' })
    expect(describeEvent({ kind: 'snapshot', count: 5 }).text).toBe('Historique du relais lu : 5 message(s)')
    expect(describeEvent({ kind: 'resync' }).mark).toBe('!')
    expect(describeEvent({ kind: 'ack', id: 'm', latency: 12 }).text).toBe('Message confirmé en 12 ms')
    expect(describeEvent({ kind: 'failed', id: 'm', reason: 'not_connected' })).toEqual({
      mark: '✕',
      text: 'Message refusé : non connecté',
    })
  })

  it('marque l\'état fermé avec une cause comme un échec', () => {
    expect(describeEvent({ kind: 'status', status: 'closed', failure: 'bad_token' })).toEqual({
      mark: '✕',
      text: 'État : fermé (jeton refusé)',
    })
    expect(describeEvent({ kind: 'status', status: 'connected', failure: null }).mark).toBe('·')
  })

  it('affiche un tiret sans mesure de latence', () => {
    expect(formatLatency(null)).toBe('–')
    expect(formatLatency(42)).toBe('42 ms')
  })
})
```

### `lan/LanTimeline.tsx` (nouveau)

```tsx
//apps\chat\src\lan\LanTimeline.tsx
import type { RoomMessage } from '@attendancy/chat'
import { button, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { formatTime, reasonLabel } from './format'

// Messages du salon. Le défilement est natif : `flex-col-reverse` ancre la liste en bas, et les
// messages sont rendus du plus récent au plus ancien pour apparaître dans l'ordre normal.

export function LanTimeline({
  messages,
  onRetry,
}: {
  messages: RoomMessage[]
  onRetry: (id: string) => void
}) {
  if (messages.length === 0) {
    return (
      <p role="status" className={cn(typography.small, 'rounded-md border border-dashed border-foreground/20 p-6 text-center text-foreground/60')}>
        Aucun message pour l&apos;instant.
      </p>
    )
  }

  return (
    <ol
      aria-label="Messages du salon"
      className="flex h-[50vh] flex-col-reverse gap-2 overflow-y-auto rounded-md border border-foreground/10 p-3"
    >
      {[...messages].reverse().map((m) => (
        <li
          key={m.id}
          className={cn(
            'flex max-w-[85%] flex-col gap-0.5 rounded-md px-3 py-2',
            m.own ? 'self-end bg-primary/10' : 'self-start bg-foreground/5',
          )}
        >
          <span className={cn(typography.xsmall, 'text-foreground/60')}>
            {m.own ? 'Moi' : (m.authorName ?? 'Anonyme')} · {formatTime(m.createdAt)}
          </span>
          <p className={cn(typography.small, 'whitespace-pre-wrap break-words')}>{m.content}</p>
          {m.own && <Delivery message={m} onRetry={onRetry} />}
        </li>
      ))}
    </ol>
  )
}

// Le texte dit l'état : jamais la couleur seule
function Delivery({ message, onRetry }: { message: RoomMessage; onRetry: (id: string) => void }) {
  if (message.status === 'sending') {
    return <span className={cn(typography.xsmall, 'text-foreground/60')}>Envoi…</span>
  }
  if (message.status === 'sent') {
    return <span className={cn(typography.xsmall, 'text-foreground/60')}>✓ Confirmé par le relais</span>
  }
  return (
    <span className={cn(typography.xsmall, 'flex items-center gap-2 text-destructive')}>
      ✕ Refusé : {reasonLabel(message.reason ?? 'unknown')}
      <button type="button" onClick={() => onRetry(message.id)} className={cn(button.secondary, 'px-2 py-0.5 text-xs')}>
        Réessayer
      </button>
    </span>
  )
}
```

### `lan/LanInspector.tsx` (nouveau)

```tsx
//apps\chat\src\lan\LanInspector.tsx
import type { LanRoomState } from '@attendancy/chat'
import { card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { describeEvent, formatLatency, formatTime } from './format'
import type { LanSessionState } from './session'

// Ce qui se passe en interne, rien de plus : état, rôle, adresse, pairs, historique rattrapé,
// compteurs, délai de confirmation, et un journal court (les 50 derniers événements).

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-foreground/60">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  )
}

export function LanInspector({ session, room }: { session: LanSessionState; room: LanRoomState | null }) {
  if (!room || !session.role) {
    return (
      <aside aria-label="Inspecteur" className={cn(card.soft, typography.small, 'text-foreground/60')}>
        Ouvrez ou rejoignez un salon pour voir ce qui se passe.
      </aside>
    )
  }

  // Invité : le relais ne donne le nombre d'appareils qu'à l'entrée, on lit le dernier « welcome »
  const lastWelcome = [...room.journal].reverse().find((j) => j.event.kind === 'welcome')
  const peers =
    session.role === 'host'
      ? (session.hosting?.peers ?? null)
      : lastWelcome?.event.kind === 'welcome'
        ? lastWelcome.event.peers
        : null

  const { stats } = room
  const address =
    session.role === 'host'
      ? `${session.hosting?.addresses[0] ?? '?'}:${session.hosting?.port ?? '?'}`
      : (session.target ?? '?')

  return (
    <aside aria-label="Inspecteur" className="flex flex-col gap-4">
      <section aria-labelledby="lan-inspect-state" className={cn(card.soft, 'flex flex-col gap-2')}>
        <h2 id="lan-inspect-state" className={typography.h6}>
          Connexion
        </h2>
        <dl className={cn(typography.small, 'flex flex-col gap-1')}>
          <Row label="Rôle" value={session.role === 'host' ? 'Hôte' : 'Invité'} />
          <Row label="Transport" value={session.role === 'host' ? 'local (même appareil)' : 'réseau (WebSocket)'} />
          <Row label="Adresse" value={address} />
          <Row
            label={session.role === 'host' ? 'Appareils connectés' : "Appareils à l'entrée"}
            value={peers === null ? '–' : String(peers)}
          />
          <Row label="Historique" value={room.omitted > 0 ? `${room.omitted} message(s) non reçu(s)` : 'complet'} />
        </dl>
      </section>

      <section aria-labelledby="lan-inspect-counts" className={cn(card.soft, 'flex flex-col gap-2')}>
        <h2 id="lan-inspect-counts" className={typography.h6}>
          Messages
        </h2>
        <dl className={cn(typography.small, 'flex flex-col gap-1')}>
          <Row label="Envoyés (confirmés)" value={String(stats.sent)} />
          <Row label="Reçus" value={String(stats.received)} />
          <Row label="Refusés" value={String(stats.failed)} />
          <Row label="Confirmation : dernier" value={formatLatency(stats.ackLatency.last)} />
          <Row label="Confirmation : moyenne" value={formatLatency(stats.ackLatency.average)} />
        </dl>
      </section>

      <details open className={cn(card.soft, 'flex flex-col gap-2')}>
        <summary className={cn(typography.h6, 'cursor-pointer')}>Journal</summary>
        {room.journal.length === 0 ? (
          <p className={cn(typography.xsmall, 'text-foreground/60')}>Rien pour l&apos;instant.</p>
        ) : (
          <ol className={cn(typography.xsmall, 'flex max-h-72 flex-col gap-1 overflow-y-auto')}>
            {[...room.journal].reverse().map((entry, i) => {
              const line = describeEvent(entry.event)
              return (
                <li key={`${entry.at}-${i}`} className="flex gap-2">
                  <span className="shrink-0 text-foreground/60">{formatTime(entry.at)}</span>
                  <span aria-hidden className="shrink-0">
                    {line.mark}
                  </span>
                  <span>{line.text}</span>
                </li>
              )
            })}
          </ol>
        )}
      </details>
    </aside>
  )
}
```

### `lan/LanPage.tsx` (nouveau)

```tsx
//apps\chat\src\lan\LanPage.tsx
import { useEffect, useState, type FormEvent } from 'react'
import { useAuthUser } from '@attendancy/auth'
import { describeLan } from '@attendancy/ui'
import { button, card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { ROOM_PORT } from './constants'
import { LanInspector } from './LanInspector'
import { LanTimeline } from './LanTimeline'
import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
import { canHost, lanSession, type LanSessionState } from './session'
import { useLanSession, useRoomState } from './useLan'

// Page /lan : le salon LAN seul, sans le chat en ligne. Hors du layout `_app` : ni
// ChatSyncProvider, ni liste de canaux, ni outbox. Elle ne demande aucune session.

const FIELD =
  'h-9 w-full rounded-md border border-foreground/20 bg-background px-3 text-sm disabled:opacity-60'

export function LanPage() {
  const user = useAuthUser()
  const session = useLanSession()
  const room = useRoomState(session.room)

  // Le compte ne fournit que le nom proposé : l'identité du salon est celle de l'appareil
  const accountName = user && 'name' in user ? ((user as { name?: string | null }).name ?? null) : null
  const [name, setName] = useState(() => initialName(accountName))
  const [address, setAddress] = useState(() => readLastAddress() ?? '')

  // Reprise : relais du salon resté ouvert (rechargement), ou séance /local qui l'occupe
  useEffect(() => {
    void lanSession.inspect(resolveIdentity(name))
    // une seule fois à l'ouverture de la page : le nom choisi ensuite ne relance rien
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const view = describeLan(room?.status ?? 'idle', room?.failure ?? null)

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className={typography.h5}>Réseau local</h1>
          <p role="status" className={cn(typography.small, 'flex items-center gap-2 font-medium')}>
            <span
              aria-hidden
              className={cn(
                'inline-block size-2.5 shrink-0 rounded-full border-2',
                view.tone === 'on' && 'border-primary bg-primary',
                view.tone === 'wait' && 'border-dashed border-foreground/60',
                view.tone === 'error' && 'border-destructive bg-destructive',
                view.tone === 'off' && 'border-foreground/60',
              )}
            />
            {view.label}
          </p>
        </div>
        {view.detail && (
          <p role="alert" className={cn(typography.small, 'text-destructive')}>
            {view.detail}
          </p>
        )}

        <Controls
          session={session}
          name={name}
          onName={setName}
          address={address}
          onAddress={setAddress}
        />

        <LanTimeline messages={room?.messages ?? []} onRetry={(id) => void lanSession.retry(id)} />
        <Composer disabled={!session.room} />
      </div>

      <LanInspector session={session} room={room} />
    </div>
  )
}

function Controls({
  session,
  name,
  onName,
  address,
  onAddress,
}: {
  session: LanSessionState
  name: string
  onName: (name: string) => void
  address: string
  onAddress: (address: string) => void
}) {
  const active = session.phase === 'active'
  const busy = session.phase === 'starting'

  function join(e: FormEvent) {
    e.preventDefault()
    lanSession.join(resolveIdentity(name), address)
  }

  return (
    <section aria-labelledby="lan-config" className={cn(card.soft, 'flex flex-col gap-4')}>
      <h2 id="lan-config" className={typography.h6}>
        Configuration
      </h2>

      <label className="flex flex-col gap-1">
        <span className={cn(typography.small, 'font-medium')}>Nom affiché</span>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          disabled={active || busy}
          maxLength={100}
          className={FIELD}
        />
        <span className={cn(typography.xsmall, 'text-foreground/60')}>
          Déclaré par cet appareil : les autres ne peuvent pas le vérifier.
        </span>
      </label>

      {!active && (
        <>
          {canHost && (
            <div className="flex flex-col gap-2">
              <h3 className={cn(typography.small, 'font-medium')}>Héberger le salon</h3>
              {session.foreignRelay ? (
                <>
                  <p className={cn(typography.small, 'text-foreground/70')}>
                    Une séance ouverte depuis la page Local occupe le relais de cette application. Fermez-la pour
                    ouvrir le salon.
                  </p>
                  <button
                    type="button"
                    onClick={() => void lanSession.closeForeignRelay()}
                    className={cn(button.secondary, 'self-start')}
                  >
                    Fermer la séance Local
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void lanSession.host(resolveIdentity(name))}
                  className={cn(button.primary, 'self-start')}
                >
                  {busy ? 'Ouverture…' : 'Ouvrir le salon'}
                </button>
              )}
            </div>
          )}

          <form onSubmit={join} className="flex flex-col gap-2">
            <h3 className={cn(typography.small, 'font-medium')}>Rejoindre un salon</h3>
            <label className="flex flex-col gap-1">
              <span className={cn(typography.xsmall, 'text-foreground/60')}>
                Adresse de l&apos;hôte (affichée sur son écran)
              </span>
              <input
                value={address}
                onChange={(e) => onAddress(e.target.value)}
                placeholder={`192.168.1.20:${ROOM_PORT}`}
                inputMode="decimal"
                autoComplete="off"
                className={FIELD}
              />
            </label>
            <button type="submit" disabled={busy || !address.trim()} className={cn(button.primary, 'self-start')}>
              Rejoindre
            </button>
          </form>
        </>
      )}

      {active && (
        <div className="flex flex-col gap-2">
          {session.role === 'host' && session.hosting ? (
            <>
              <p className={cn(typography.small, 'text-foreground/70')}>
                Salon ouvert. Les autres appareils, sur le même réseau, saisissent l&apos;une de ces adresses :
              </p>
              <ul className={cn(typography.small, 'flex flex-col gap-1 font-mono')}>
                {session.hosting.addresses.map((a) => (
                  <li key={a} className="select-all">
                    {a}:{session.hosting?.port}
                  </li>
                ))}
              </ul>
              <p className={cn(typography.xsmall, 'text-foreground/60')}>
                Si personne ne parvient à se connecter, autorisez l&apos;application dans le pare-feu Windows
                (réseau privé).
              </p>
            </>
          ) : (
            <p className={cn(typography.small, 'text-foreground/70')}>Salon rejoint : {session.target}</p>
          )}
          <button type="button" onClick={() => void lanSession.leave()} className={cn(button.secondary, 'self-start')}>
            {session.role === 'host' ? 'Fermer le salon' : 'Quitter'}
          </button>
        </div>
      )}

      {session.problem && (
        <p role="alert" className={cn(typography.small, 'text-destructive')}>
          {session.problem.message}
        </p>
      )}
    </section>
  )
}

function Composer({ disabled }: { disabled: boolean }) {
  const [text, setText] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    setText('')
    void lanSession.send(content)
  }

  // Envoyer reste possible hors connexion : le message échoue avec sa raison et se renvoie,
  // ce qui montre précisément ce qui se passe
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? 'Ouvrez ou rejoignez un salon' : 'Écrire un message…'}
        aria-label="Message"
        className={FIELD}
      />
      <button type="submit" disabled={disabled || !text.trim()} className={button.primary}>
        Envoyer
      </button>
    </form>
  )
}
```

### `routes/lan.tsx` (nouveau)

```tsx
//apps\chat\src\routes\lan.tsx
import { createFileRoute } from '@tanstack/react-router'
import { LanPage } from '../lan/LanPage'

// Hors du layout `_app` : aucune garde d'auth, aucun fournisseur du chat en ligne
export const Route = createFileRoute('/lan')({
  component: LanPage,
})
```

### `native/LocalHostProvider.tsx` : bloc à remplacer

Remplace le `useEffect` « Au démarrage » par celui-ci, et ajoute l'import `import { ROOM_SESSION_ID } from '../lan/constants'` en tête de fichier. Le relais du salon public n'appartient pas au chat en ligne : sans ce garde, le moteur y attacherait un transport dont il ignorerait tous les messages.

```tsx
  // Au démarrage : un relais déjà ouvert (rechargement) reçoit son transport sans repasser par
  // /local. Le relais du salon public (/lan) est exclu : il n'appartient pas au chat en ligne.
  // Au démontage (déconnexion, autre utilisateur) : détaché. Le moteur ou l'utilisateur
  // qui change recrée ce transport avec la nouvelle identité.
  useEffect(() => {
    if (!engine || !isTauri()) return
    let cancelled = false
    void tauriHub
      .current()
      .then((current) => {
        if (!cancelled && current && current.sessionId !== ROOM_SESSION_ID) attach()
      })
      .catch(() => {})
    return () => {
      cancelled = true
      detach()
    }
  }, [engine, attach, detach])
```

### Lien vers `/lan` depuis la page channels

À placer où tu veux (import `Link` de `@tanstack/react-router`) :

```tsx
<Link to="/lan">Réseau local</Link>
```

## À vérifier à la main

- **Cas sans Internet** :
  - Ouvrir `/lan` avec l'onglet Réseau ouvert : aucune requête. Si l'écran de chargement s'attarde, c'est le renouvellement de jeton de `getSession`, que l'interrupteur de l'étape 3 supprimera.
  - Si `AppProvider` fait un appel au démarrage, envoie-le-moi.
- **Hébergement sur Windows** :
  - « Ouvrir le salon » affiche les adresses avec le port 47800.
  - « Fermer le salon » rend le port (un second « Ouvrir » réussit).
  - Un port déjà pris affiche le message du relais.
- **Rejoindre depuis un autre appareil** : l'adresse sans port fonctionne, une adresse publique est refusée avec le message d'exemple.
- **Échanges** :
  - Le message de l'invité arrive chez l'hôte et inversement, avec « Confirmé » et un délai en ms.
  - Couper le Wi-Fi de l'invité : le journal montre « Connexion perdue » puis « Reconnexion n°1… ».
  - Écrire hors connexion : « Refusé : non connecté » et « Réessayer » fonctionne.
- **Même compte sur deux appareils** : les messages circulent, c'est le cas qui motive l'id d'appareil.
- **Quitter la page** : revenir depuis `/channels` retrouve le salon et son journal. Recharger l'interface côté hôte reprend le relais sans le relancer.
- **Coexistence avec `/local`** : une séance `/local` ouverte fait apparaître « Fermer la séance Local » dans `/lan`. À l'inverse, `/local` affichera le relais du salon comme une séance ouverte, car il n'y a qu'un relais par application.

Le message du dernier jeu de tests `lan-transport.trace.test.ts` (« absence de WebSocket ») ne vérifie quelque chose que dans un environnement sans WebSocket global. Dans un environnement de test qui en fournit un, il passe sans rien asserter.

