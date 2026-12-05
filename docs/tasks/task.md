Voici la livraison : 1 fichier serveur et 4 fichiers client modifiés (complets), 2 nouveaux fichiers de tests. Rien n'a été exécuté.

## Serveur

Le rejeu est cherché par id **avant** tout contrôle. Un message déjà enregistré et identique coûte alors une lecture, sans appartenance, sans clés ni vérification de signature. `refuse()` n'a plus besoin de relire le rejeu et lève directement l'erreur. La relecture après insertion reste, pour le cas de course.

```ts
// apps/web/src/services/message/database/message.relayed.ts
import { prisma } from '@/lib/prisma'
import { tryConstraint } from '@/utils/server/prisma'
import { AppError } from '@/utils/server/error'
import { invalidateEvent } from '@/cache/server/graph'
import { isChannelMember } from '@/services/channel-member/server'
import type { RelayedMessageOutput } from '../validation'
import { getMessageById } from './message.queries'
import { checkParent, isReplay, isTrustedCreatedAt, MESSAGE, type MessageRefusal } from '../policy'
import { checkSignature } from './message.signature'

// Enregistre un message relayé par un pont : l'ENVOYEUR (uploaderId, la session) n'est pas
// l'AUTEUR (authorId, déclaré par le message). Le pont n'est jamais une identité d'auteur.
//
// Ce que le serveur croit, et pourquoi :
// - l'auteur n'est cru que si la signature est valide contre SES clés (seule preuve possible :
//   un pont sans la clé privée de l'auteur ne peut pas fabriquer un message en son nom) ;
// - la signature est OBLIGATOIRE ici, quel que soit MESSAGE.SIGNATURE_REQUIRED ;
// - l'auteur ET l'envoyeur doivent voir le canal (même orgId, celui de la session de l'envoyeur) :
//   l'auteur pour ne pas faire parler quelqu'un dans un canal fermé, l'envoyeur pour que le pont
//   ne pousse rien dans un canal qu'il n'est pas censé connaître.
//
// Idempotent par id, comme createMessage, avec une différence : l'id déjà pris par un autre
// auteur, canal ou parent n'est pas un rejeu mais un conflit (ID_TAKEN), jamais un succès.
// Un rejeu légitime passe avant TOUT contrôle (appartenance, parent, clés, signature) : il est
// cherché par id dès l'entrée. C'est le cas courant d'un pont qui rattrape son relais (ids déjà
// connus du serveur) : une lecture par id, sans vérification de signature, et un appareil révoqué
// ou un auteur sorti du canal depuis ne change rien à un message déjà enregistré.
//
//   { id, created: true, createdAt }  -> nouvelle insertion, cache invalidé
//   { id, created: false, createdAt } -> déjà existant, date d'origine retournée
//
// R3 : la date déclarée n'est retenue que si elle est plausible ; sinon heure du serveur. La
// signature se vérifie toujours sur la date DÉCLARÉE (avant plafonnement), car c'est elle qui a
// été signée : un message resté plus de 7 jours hors ligne est donc accepté, mais daté de sa
// synchronisation.
export async function createRelayedMessage({
  orgId,
  uploaderId,
  ...message
}: RelayedMessageOutput & { uploaderId: string; orgId: string }) {
  const { id, channelId, authorId, content } = message
  const parentId = message.parentId ?? null
  const now = new Date()
  const createdAt = isTrustedCreatedAt(message.createdAt, now) ? message.createdAt : now

  // Même message, même auteur, même canal, même parent : un vrai rejeu (R2)
  const findReplay = async () => {
    const existing = await getMessageById(id)
    return existing && isReplay(existing, { userId: authorId, channelId, parentId }) ? existing : null
  }

  // Rejeu d'abord, avant tout contrôle : voir l'en-tête
  const replayed = await findReplay()
  if (replayed) return { id, created: false, createdAt: replayed.createdAt }

  // Le rejeu a déjà été écarté en entrée : un refus est un refus
  const refuse = (refusal: MessageRefusal): never => {
    const e = MESSAGE.ERRORS[refusal]
    throw new AppError({ message: e.error, code: e.code })
  }

  if (!(await isChannelMember({ channelId, userId: authorId, orgId }))) return refuse('NOT_MEMBER')
  // Un pont qui relaie ses propres messages : un seul contrôle suffit
  if (uploaderId !== authorId && !(await isChannelMember({ channelId, userId: uploaderId, orgId }))) {
    return refuse('NOT_MEMBER')
  }

  // Même contrôle que createMessage : le parent existe, du même canal, non supprimé
  if (parentId) {
    const parent = await prisma.message.findUnique({
      where: { id: parentId },
      select: { channelId: true, deletedAt: true },
    })
    const refusal = checkParent(parent, channelId)
    if (refusal) return refuse(refusal)
  }

  // La seule preuve de l'auteur : sa signature, vérifiée contre SES clés, obligatoire ici.
  // message.createdAt (avant plafonnement) : c'est la date que l'auteur a signée.
  const signatureRefusal = await checkSignature(
    { id, channelId, userId: authorId, content, parentId, createdAt: message.createdAt, signature: message.signature },
    { required: true },
  )
  if (signatureRefusal) return refuse(signatureRefusal)

  // Ligne construite champ par champ : ni authorId ni uploaderId ne vont à Prisma.
  // updatedAt posé ici, à l'instant de l'insertion : c'est la date d'ARRIVÉE que lisent les autres
  // ponts (policy R4). Un message relayé arrive justement avec une createdAt ancienne.
  const { count } = await tryConstraint(
    prisma.message.createMany({
      data: [
        { id, channelId, userId: authorId, content, parentId, createdAt, updatedAt: new Date(), signature: message.signature },
      ],
      skipDuplicates: true,
    }),
  )
  if (count > 0) {
    await invalidateEvent('MESSAGE_CREATED', orgId, channelId)
    return { id, created: true, createdAt }
  }

  // Doublon apparu entre l'entrée et l'insertion (course) : succès seulement si c'est le même
  // message du même auteur, sinon conflit
  const replay = await findReplay()
  if (!replay) throw new AppError({ message: MESSAGE.ERRORS.ID_TAKEN.error, code: MESSAGE.ERRORS.ID_TAKEN.code })
  return { id, created: false, createdAt: replay.createdAt }
}
```

```ts
// apps/web/src/services/message/__tests__/message-relayed.replay.unit.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authAccess, getDeviceKeys, isChannelMember, messageCreateMany, messageFindUnique, invalidateEvent } =
  vi.hoisted(() => ({
    authAccess: vi.fn(),
    getDeviceKeys: vi.fn(),
    isChannelMember: vi.fn(),
    messageCreateMany: vi.fn(),
    messageFindUnique: vi.fn(),
    invalidateEvent: vi.fn(),
  }))

vi.mock('server-only', () => ({}))
vi.mock('@/services/auth', () => ({ authAccess }))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
vi.mock('@/services/channel-member/server', () => ({ isChannelMember }))
vi.mock('@/lib/prisma', () => ({
  prisma: { message: { createMany: messageCreateMany, findUnique: messageFindUnique } },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { createRelayedMessagesAction } from '../actions/message.relayed'

const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const ORG = '66666666-6666-4666-8666-666666666666'
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'

// Signature de la bonne forme (64 octets en base64) mais SANS valeur : si le serveur la vérifiait,
// le message serait refusé. Un rejeu ne doit donc jamais la vérifier.
const FAKE_SIGNATURE = `${'A'.repeat(86)}==`

const ORIGINAL = new Date('2026-12-01T10:00:00.000Z')

describe('createRelayedMessage : un rejeu est cherché avant tout contrôle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
    // Le message existe déjà : même auteur, même canal, même parent
    messageFindUnique.mockResolvedValue({
      id: ID,
      channelId: CH,
      parentId: null,
      deletedAt: null,
      createdAt: ORIGINAL,
      user: { id: A },
    })
  })

  it("répond created: false sans contrôler l'appartenance, les clés ni la signature, ni écrire", async () => {
    const res = await createRelayedMessagesAction([
      {
        id: ID,
        channelId: CH,
        authorId: A,
        content: 'Déjà enregistré',
        parentId: null,
        createdAt: ORIGINAL.toISOString(),
        signature: FAKE_SIGNATURE,
      },
    ])

    expect(res).toEqual({ data: [{ id: ID, data: { id: ID, created: false, createdAt: ORIGINAL } }] })
    expect(isChannelMember).not.toHaveBeenCalled()
    expect(getDeviceKeys).not.toHaveBeenCalled()
    expect(messageCreateMany).not.toHaveBeenCalled()
    expect(invalidateEvent).not.toHaveBeenCalled()
  })
})
```

## Client

`BridgeUp` reçoit `add(envs)` pour injecter des messages comme s'ils venaient d'arriver. Le reste du fichier est inchangé.

```ts
//packages/chat/src/bridge-up.ts
import type { Envelope } from './types'
import { envelopeVolume } from './volume'

// Montée du pont : un appareil connecté au LAN ET à Internet recopie sur le serveur central les
// messages que le réseau local a reçus. Le serveur est la vérité, le LAN du « au mieux » : si un
// envoi échoue, on réessaie au cycle suivant (le serveur est idempotent par id).
//
// Module générique, sans notion métier ni serveur ni relais : tout est injecté. Les messages
// gardent leur auteur d'origine ; le pont n'est jamais une identité d'auteur.
//
// Durées (interval, maxInterval) : en millisecondes. Volumes : en octets (voir volume.ts).
//
// Source : les messages REÇUS du réseau local, au fil de l'eau (jamais ceux de l'hôte, qui
// partent déjà par son propre moteur, ni ceux descendus du serveur, qui n'y remontent pas), plus
// ceux que l'appelant ajoute avec add() (rattrapage de ce que le relais gardait déjà).
// Ils attendent dans une file bornée EN MÉMOIRE (dédoublonnée par id, le plus ancien évincé en
// cas de débordement) : un redémarrage de l'application la perd.
// Un message sans signature ne peut pas être prouvé côté serveur : il est écarté et compté.
//
// Cycle : toutes les `interval`, un lot d'au plus `batchSize` messages part en un seul envoi,
// avec un verdict par message, dans l'ordre :
// - done : enregistré (ou déjà connu du serveur), retiré de la file ;
// - retry : refus transitoire, remis en fin de file ; abandonné après `maxAttempts` verdicts retry ;
// - drop : refus définitif, retiré de la file.
// Un envoi qui échoue en entier (réseau, session...) garde tout et rallonge le délai (x2 à chaque
// échec, plafonné). Un lot plein est suivi tout de suite d'un autre, dans la limite de maxChain.
// Internet désactivé : aucun envoi ni cycle planifié, la file continue de se remplir ; il reprend
// au retour d'Internet.

export type BridgeUpVerdict = 'done' | 'retry' | 'drop'

export type BridgeUpResult = {
  verdict: BridgeUpVerdict
  // Cause du verdict, informative (code d'erreur du serveur...)
  reason?: string
}

export type BridgeUpEvent =
  // Fin d'un envoi : messages envoyés, enregistrés, à réessayer, abandonnés ; volume envoyé
  // (envois réussis seulement) ; messages encore en file
  | { kind: 'up_cycle'; sent: number; done: number; retried: number; dropped: number; volume: number; queued: number }
  // Message reçu du LAN mais écarté avant la file (non signé)
  | { kind: 'up_skipped'; id: string; reason: 'unsigned' }
  // Message abandonné : refus définitif du serveur ou trop de tentatives (reason 'attempts')
  | { kind: 'up_dropped'; id: string; reason: string }
  // File pleine : les plus anciens messages ont été évincés
  | { kind: 'up_overflow'; evicted: number }
  // Envoi impossible en entier (réseau, session...) : prochaine tentative dans `delay`
  | { kind: 'up_failed'; reason: string; delay: number }

export type BridgeUpDeps = {
  // Messages reçus du réseau local. Rend la fonction de désabonnement.
  subscribe: (cb: (env: Envelope) => void) => () => void
  // Envoie un lot (au plus batchSize). Un verdict par message, dans le même ordre.
  // Rejette si l'envoi entier échoue.
  send: (items: Envelope[]) => Promise<BridgeUpResult[]>
  // Interrupteur Internet de l'application
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
  interval?: number
  maxInterval?: number
  // Messages par envoi (le serveur en borne le nombre)
  batchSize?: number
  // Messages gardés en file au plus
  capacity?: number
  // Verdicts retry acceptés par message avant abandon
  maxAttempts?: number
  // Envois immédiats d'affilée quand les lots sont pleins
  maxChain?: number
  onEvent?: (e: BridgeUpEvent) => void
}

export interface BridgeUp {
  /** Démarre : file vide, abonnement aux messages du réseau local. */
  start(): void
  stop(): void
  /**
   * Ajoute des messages à la file comme s'ils venaient d'être reçus (rattrapage de ce que le
   * relais gardait déjà). Mêmes règles que le direct : non signés écartés, doublons ignorés,
   * file bornée. Sans effet tant que le pont n'est pas démarré.
   */
  add(envs: Envelope[]): void
}

type Entry = { env: Envelope; attempts: number }

// Raison d'un rejet : Error('x'), { code: 'x' } ou chaîne.
function reasonOf(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  if (e && typeof e === 'object' && 'code' in e) return String((e as { code: unknown }).code)
  return ''
}

export function createBridgeUp(deps: BridgeUpDeps): BridgeUp {
  const {
    subscribe,
    send,
    internet,
    interval = 10_000,
    maxInterval = 60_000,
    batchSize = 100,
    capacity = 1000,
    maxAttempts = 5,
    maxChain = 20,
    onEvent,
  } = deps

  // Ordre d'arrivée : Map garde l'ordre d'insertion
  const queue = new Map<string, Entry>()
  // Ids déjà réglés (enregistrés ou abandonnés), bornés : un message livré deux fois ne repart pas
  const settled = new Set<string>()
  let active = false
  // Chaque start() ouvre une génération : un envoi en vol après stop() ne change plus rien
  let generation = 0
  let inFlight = -1
  let failures = 0
  let chain = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let unsubscribeInternet: (() => void) | undefined
  let unsubscribeLan: (() => void) | undefined

  // Informatif : aucun comportement n'en dépend
  const emit = (e: BridgeUpEvent) => {
    try {
      onEvent?.(e)
    } catch {
      /* un observateur défaillant n'arrête pas le pont */
    }
  }

  function remember(id: string) {
    settled.add(id)
    if (settled.size > capacity) {
      const oldest = settled.values().next().value
      if (oldest !== undefined) settled.delete(oldest)
    }
  }

  function receive(env: Envelope) {
    if (!active) return
    if (!env.sig) {
      emit({ kind: 'up_skipped', id: env.id, reason: 'unsigned' })
      return
    }
    if (queue.has(env.id) || settled.has(env.id)) return
    queue.set(env.id, { env, attempts: 0 })
    if (queue.size > capacity) {
      let evicted = 0
      for (const id of queue.keys()) {
        if (queue.size <= capacity) break
        queue.delete(id)
        evicted += 1
      }
      emit({ kind: 'up_overflow', evicted })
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
    unsubscribeLan?.()
    unsubscribeLan = undefined
    unsubscribeInternet?.()
    unsubscribeInternet = undefined
    queue.clear()
    settled.clear()
  }

  function start() {
    if (active) return
    active = true
    generation += 1
    queue.clear()
    settled.clear()
    failures = 0
    chain = 0
    unsubscribeLan = subscribe(receive)
    unsubscribeInternet = internet.subscribe(() => {
      // Coupé : plus rien de planifié (un envoi déjà en vol finit, sans suite).
      if (!internet.enabled()) {
        clearTimeout(timer)
        timer = undefined
        return
      }
      // Revenu : envoyer tout de suite ce qui a attendu
      failures = 0
      chain = 0
      schedule(0)
    })
    schedule(0)
  }

  function add(envs: Envelope[]) {
    envs.forEach(receive)
  }

  async function cycle(mine: number) {
    if (mine !== generation || inFlight === mine) return
    inFlight = mine
    let delay: number | null = null
    try {
      delay = await flush(mine)
    } finally {
      if (inFlight === mine) inFlight = -1
    }
    if (delay !== null && mine === generation) schedule(delay)
  }

  // Un envoi. Rend le délai avant le suivant, ou null : arrêté ou Internet coupé, rien à planifier.
  async function flush(mine: number): Promise<number | null> {
    if (!internet.enabled()) return null
    if (queue.size === 0) {
      chain = 0
      return interval
    }

    const batch = [...queue.entries()].slice(0, batchSize)
    const items = batch.map(([, entry]) => entry.env)
    let results: BridgeUpResult[]
    try {
      results = await send(items)
      // Un verdict par message : sinon la réponse ne se rattache à rien, on réessaiera
      if (results.length !== items.length) throw new Error('bad_response')
    } catch (e) {
      if (mine !== generation) return null
      failures += 1
      const delay = Math.min(interval * 2 ** failures, maxInterval)
      emit({ kind: 'up_failed', reason: reasonOf(e), delay })
      return delay
    }
    if (mine !== generation) return null
    failures = 0

    let done = 0
    let retried = 0
    let dropped = 0
    batch.forEach(([id, entry], i) => {
      // Évincé pendant l'envoi : plus dans la file, rien à mettre à jour
      if (queue.get(id) !== entry) return
      const { verdict, reason } = results[i]!
      if (verdict === 'done') {
        queue.delete(id)
        remember(id)
        done += 1
        return
      }
      if (verdict === 'retry') {
        entry.attempts += 1
        queue.delete(id)
        if (entry.attempts >= maxAttempts) {
          remember(id)
          dropped += 1
          emit({ kind: 'up_dropped', id, reason: 'attempts' })
        } else {
          // Remis en fin de file : il ne bloque pas les messages suivants
          queue.set(id, entry)
          retried += 1
        }
        return
      }
      queue.delete(id)
      remember(id)
      dropped += 1
      emit({ kind: 'up_dropped', id, reason: reason ?? 'refused' })
    })

    const volume = items.reduce((sum, env) => sum + envelopeVolume(env), 0)
    emit({ kind: 'up_cycle', sent: items.length, done, retried, dropped, volume, queued: queue.size })

    // Lot plein et d'autres messages en attente : envoyer tout de suite, mais pas indéfiniment
    if (items.length === batchSize && queue.size > retried && chain < maxChain) {
      chain += 1
      return 0
    }
    chain = 0
    return interval
  }

  return { start, stop, add }
}
```

`pickCatchUp` est une fonction pure : elle retire les messages de l'hôte, les ids déjà lus sur le serveur et les non signés, puis garde les derniers messages de chaque canal.

```ts
//apps/chat/src/lan/bridge-map.ts
import type { BridgeOutcome, BridgeUpResult, Envelope } from '@attendancy/chat'

// Traduction entre le moteur du pont (packages/chat) et le serveur, dans les deux sens :
// descente (réponse de getBridgeMessagesAction -> enveloppes) et montée (enveloppes ->
// createRelayedMessagesAction, résultats -> verdicts).
// Module pur : aucun import de l'app, pour rester testable seul. Les types ci-dessous décrivent
// la forme attendue ; si l'action change, l'appel dans bridge.ts cesse de compiler.
//
// Le RPC rend du JSON : les dates arrivent en chaîne ISO, ou déjà converties en Date par le client.
// Les deux sont acceptées.

type Dated = Date | string

// Curseur de lecture d'un canal, tel que l'action l'attend (updatedAt en chaîne ISO)
export type BridgeCursor = { updatedAt: string; id?: string }

export type BridgeMessageRow = {
  id: string
  channelId: string
  userId: string | null
  content: string
  createdAt: Dated
  parentId: string | null
  // Signature Ed25519 en base64, absente pour un message non signé
  signature: string | null
  user: { firstName: string | null; lastName: string | null } | null
}

export type BridgeChannelResult =
  | { channelId: string; items: BridgeMessageRow[]; more: boolean; next: { updatedAt: Dated; id?: string } }
  | { channelId: string; error: string; code: string }

const iso = (d: Dated) => new Date(d).toISOString()

export const toCursor = (next: { updatedAt: Dated; id?: string }): BridgeCursor =>
  next.id ? { updatedAt: iso(next.updatedAt), id: next.id } : { updatedAt: iso(next.updatedAt) }

// Message du serveur -> enveloppe du LAN, auteur et signature d'origine inchangés.
// Sans auteur (compte supprimé) : aucune enveloppe possible, le message est ignoré.
export function toEnvelope(row: BridgeMessageRow): Envelope | null {
  if (!row.userId) return null
  const name = [row.user?.firstName, row.user?.lastName].filter(Boolean).join(' ')
  return {
    v: 1,
    id: row.id,
    channelId: row.channelId,
    authorId: row.userId,
    authorName: name || null,
    content: row.content,
    parentId: row.parentId,
    createdAt: iso(row.createdAt),
    sig: row.signature,
  }
}

// `notMemberCode` : le code d'erreur du serveur pour « pas membre du canal ». Le pont le reçoit
// sous le nom `not_member` et n'interroge plus ce canal.
export function toOutcomes(results: BridgeChannelResult[], notMemberCode: string): BridgeOutcome<BridgeCursor>[] {
  return results.map((r) => {
    if ('error' in r) {
      return { channelId: r.channelId, error: r.code === notMemberCode ? 'not_member' : r.error }
    }
    return {
      channelId: r.channelId,
      page: {
        items: r.items.flatMap((row) => toEnvelope(row) ?? []),
        more: r.more,
        next: toCursor(r.next),
      },
    }
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Montée : enveloppe du LAN -> message relayé, résultat du serveur -> verdict
// ─────────────────────────────────────────────────────────────────────────────

// Entrée d'UN message relayé, telle que createRelayedMessagesAction l'attend
export type RelayedInput = {
  id: string
  channelId: string
  authorId: string
  content: string
  parentId: string | null
  createdAt: string
  // Signature Ed25519 de l'auteur, en base64
  signature: string
}

// Résultat d'UN message du lot : succès ({ data }) ou refus ({ error, code })
export type RelayedResult =
  | { id: string | null; data: unknown }
  | { id: string | null; error: string; code?: string }

// Enveloppe -> message relayé : `sig` devient `signature`, `authorName` n'est pas envoyé (le
// serveur connaît l'auteur). Le moteur de montée écarte déjà les messages sans signature ; une
// chaîne vide serait de toute façon refusée par le serveur (refus définitif).
export const toRelayedInput = (env: Envelope): RelayedInput => ({
  id: env.id,
  channelId: env.channelId,
  authorId: env.authorId,
  content: env.content,
  parentId: env.parentId ?? null,
  createdAt: env.createdAt,
  signature: env.sig ?? '',
})

// Un verdict par résultat, dans le même ordre que l'envoi (l'action rend un résultat par message,
// dans l'ordre). `retryableCodes` : codes d'erreur du serveur qui se résorbent seuls ; tout autre
// refus est définitif.
export function toVerdicts(results: RelayedResult[], retryableCodes: readonly string[]): BridgeUpResult[] {
  return results.map((r) => {
    if (!('error' in r)) return { verdict: 'done' }
    const code = r.code ?? r.error
    return { verdict: retryableCodes.includes(code) ? 'retry' : 'drop', reason: code }
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Rattrapage de la montée : ce que le relais garde déjà au démarrage du pont
// ─────────────────────────────────────────────────────────────────────────────

// Parmi l'instantané du relais, ce qui vaut la peine d'être proposé au serveur :
// - pas les messages de l'hôte (son moteur les envoie déjà) ;
// - pas les ids que la descente a déjà lus sur le serveur (`known`) ;
// - pas les messages sans signature : ils ne se prouvent pas, et ceux qui viennent du serveur
//   (descendus sans signature) ne sont pas des messages du LAN à remonter ;
// - au plus `perChannel` derniers messages de chaque canal (ordre de l'instantané conservé),
//   pour borner le travail. Un message plus ancien que cette borne n'est pas rattrapé.
// `hostUserId` null : aucun message écarté pour cette raison.
export function pickCatchUp(
  all: Envelope[],
  { hostUserId, known, perChannel }: { hostUserId: string | null; known: ReadonlySet<string>; perChannel: number },
): Envelope[] {
  const taken = new Map<string, number>()
  const picked: Envelope[] = []
  // Du plus récent au plus ancien : on garde les `perChannel` derniers de chaque canal
  for (let i = all.length - 1; i >= 0; i--) {
    const env = all[i]!
    if (!env.sig || env.authorId === hostUserId || known.has(env.id)) continue
    const count = taken.get(env.channelId) ?? 0
    if (count >= perChannel) continue
    taken.set(env.channelId, count + 1)
    picked.push(env)
  }
  return picked.reverse()
}
```

`bridge.ts` : `startBridge` reçoit l'id de l'hôte. Au premier cycle de descente réussi, le snapshot du relais est relu une fois et proposé à la montée. Le rattrapage se refait à chaque démarrage du pont, donc au rallumage de l'interrupteur et au rechargement de l'interface.

```ts
//apps/chat/src/lan/bridge.ts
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
import { isInternetEnabled, subscribeInternet } from '@attendancy/cache'
import { ERROR_CODES } from '@/config/constants'
import { createRelayedMessagesAction, getBridgeMessagesAction } from '@/services/message/actions'
import { MESSAGE } from '@/services/message/policy'
import { tauriHostBridge, tauriHostRelayed } from '../native/host'
import { pickCatchUp, toOutcomes, toRelayedInput, toVerdicts, type BridgeCursor } from './bridge-map'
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

// `channelsFn` : relue à chaque cycle (les canaux de l'hôte). `hostUserId` : l'identité de l'hôte
// du relais. Rend la fonction d'arrêt.
// Appelée à l'ouverture d'un relais de séance : le pont démarre sauf si l'utilisateur l'a coupé.
export function startBridge(channelsFn: () => string[], hostUserId: string): () => void {
  channels = channelsFn
  hostId = hostUserId
  run()
  return () => {
    // Un démarrage plus récent a repris la main : cet arrêt ne le concerne plus
    if (channels !== channelsFn) return
    channels = null
    hostId = null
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
```

```tsx
//apps/chat/src/native/LocalHostProvider.tsx
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { createLocalHostTransport } from '@attendancy/chat'
import { useChatSync } from '@/modules/chat'
import { ROOM_SESSION_ID } from '../lan/constants'
import { startBridge } from '../lan/bridge'
import { tauriHostBridge, tauriHub } from './host'

// Le transport local de l'hôte vit aussi longtemps que le RELAIS, pas que la page /local :
// l'hôte écrit depuis /channels, et ses messages doivent partir en direct vers les appareils.
// Ce fournisseur est monté dans le layout (sous ChatSyncProvider). Il rattache le transport
// quand un relais tourne déjà au démarrage (rechargement de la webview) ; la page /local le
// rattache à l'ouverture d'une séance et le détache à sa fermeture.
// Le pont (descente du serveur vers le relais) suit la même vie : il démarre et s'arrête avec le transport.

type LocalHost = {
  // Idempotent : sans effet si le transport est déjà rattaché
  attach: () => void
  detach: () => void
}

const LocalHostContext = createContext<LocalHost | null>(null)
export const useLocalHost = () => useContext(LocalHostContext)

export function LocalHostProvider({
  userId,
  channelIds,
  children,
}: {
  userId: string
  // Canaux de l'hôte : ce que le pont lit sur le serveur
  channelIds: string[]
  children: ReactNode
}) {
  const sync = useChatSync()
  const engine = sync?.engine
  const detachRef = useRef<(() => void) | null>(null)

  // Lue à chaque cycle du pont : la liste des canaux change sans relancer le pont
  const channelIdsRef = useRef(channelIds)
  useEffect(() => {
    channelIdsRef.current = channelIds
  }, [channelIds])

  const detach = useCallback(() => {
    detachRef.current?.()
    detachRef.current = null
  }, [])

  const attach = useCallback(() => {
    // Hors Tauri (vite seul), pas de relais : rien à rattacher
    if (!engine || !isTauri() || detachRef.current) return
    const detachTransport = engine.attach(createLocalHostTransport(tauriHostBridge, { hostUserId: userId }))
    // L'identité de l'hôte : le pont n'a pas à remonter au serveur ses propres messages
    const stopBridge = startBridge(() => channelIdsRef.current, userId)
    detachRef.current = () => {
      detachTransport()
      stopBridge()
    }
  }, [engine, userId])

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

  const value = useMemo(() => ({ attach, detach }), [attach, detach])
  return <LocalHostContext.Provider value={value}>{children}</LocalHostContext.Provider>
}
```

Tests (nouveaux fichiers, petits) :

```ts
//packages/chat/tests/bridge-up.add.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBridgeUp, type BridgeUpEvent } from '../src/bridge-up'
import type { Envelope } from '../src/types'

const INTERVAL = 10_000

const env = (id: string, sig: string | null = 'c2ln'): Envelope => ({
  v: 1,
  id,
  channelId: 'canal-1',
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
  sig,
})

function setup() {
  const sent: string[][] = []
  const events: BridgeUpEvent[] = []
  const bridge = createBridgeUp({
    subscribe: () => () => {},
    send: async (items) => {
      sent.push(items.map((e) => e.id))
      return items.map(() => ({ verdict: 'done' as const }))
    },
    internet: { enabled: () => true, subscribe: () => () => {} },
    interval: INTERVAL,
    onEvent: (e) => events.push(e),
  })
  return { bridge, sent, events }
}

const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  for (let i = 0; i < 25; i++) await Promise.resolve()
}

describe('montée du pont : add (rattrapage)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('les messages ajoutés partent comme ceux reçus, sauf les non signés et les doublons', async () => {
    const t = setup()
    t.bridge.start()
    await tick()

    t.bridge.add([env('a'), env('b', null), env('a'), env('c')])
    await tick(INTERVAL)

    expect(t.sent).toEqual([['a', 'c']])
    expect(t.events).toContainEqual({ kind: 'up_skipped', id: 'b', reason: 'unsigned' })
    t.bridge.stop()
  })

  it("sans effet tant que le pont n'est pas démarré, ou une fois arrêté", async () => {
    const t = setup()
    t.bridge.add([env('a')])
    t.bridge.start()
    await tick(INTERVAL * 2)
    expect(t.sent).toEqual([])

    t.bridge.stop()
    t.bridge.add([env('b')])
    await tick(INTERVAL * 2)
    expect(t.sent).toEqual([])
  })
})
```

```ts
//apps/chat/src/lan/__tests__/bridge-catchup.test.ts
import { describe, expect, it } from 'vitest'
import type { Envelope } from '@attendancy/chat'
import { pickCatchUp } from '../bridge-map'

const HOST = 'hote-1'

const env = (id: string, over: Partial<Envelope> = {}): Envelope => ({
  v: 1,
  id,
  channelId: 'c1',
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
  sig: 'c2ln',
  ...over,
})

const ids = (envs: Envelope[]) => envs.map((e) => e.id)

describe('pont : rattrapage de la montée', () => {
  it("écarte les messages de l'hôte, les ids déjà lus sur le serveur et les non signés", () => {
    const all = [
      env('a'),
      env('b', { authorId: HOST }),
      env('c'),
      env('d', { sig: null }),
      env('e', { sig: undefined }),
      env('f'),
    ]
    const picked = pickCatchUp(all, { hostUserId: HOST, known: new Set(['c']), perChannel: 10 })
    expect(ids(picked)).toEqual(['a', 'f'])
  })

  it("garde les derniers messages de chaque canal, dans l'ordre de l'instantané", () => {
    const all = [
      env('a1'),
      env('b1', { channelId: 'c2' }),
      env('a2'),
      env('a3'),
      env('b2', { channelId: 'c2' }),
    ]
    const picked = pickCatchUp(all, { hostUserId: HOST, known: new Set(), perChannel: 2 })
    expect(ids(picked)).toEqual(['b1', 'a2', 'a3', 'b2'])
  })

  it("sans identité d'hôte, aucun message n'est écarté pour cette raison", () => {
    const picked = pickCatchUp([env('a', { authorId: HOST })], { hostUserId: null, known: new Set(), perChannel: 10 })
    expect(ids(picked)).toEqual(['a'])
  })

  it("un instantané vide ne rattrape rien", () => {
    expect(pickCatchUp([], { hostUserId: HOST, known: new Set(), perChannel: 10 })).toEqual([])
  })
})
```

## À savoir

1. **Le rattrapage n'a lieu qu'après un premier cycle de descente réussi.** Si Internet est coupé au démarrage du pont, il est reporté au retour d'Internet, ce qui est cohérent puisqu'il faut Internet pour envoyer.
2. **Un message plus ancien que les 50 derniers du canal n'est pas rattrapé,** et un message dont l'id n'a pas été lu par la descente repart au serveur, qui le répond « déjà connu » en une lecture par id.
3. **Le raccourci serveur change un comportement.** Un rejeu identique passe désormais avant tout contrôle, y compris un contrôle de signature. C'était déjà ta règle (« rejeu toujours accepté »). Les tests existants du rejeu (appareil révoqué, auteur sorti du canal) restent valides, mais je n'ai pas lancé `message-relayed.unit.test.ts` : à relire chez toi.
4. **Signature de `startBridge` modifiée** : un second paramètre `hostUserId`. Je n'ai vu aucun autre appelant que `LocalHostProvider`, mais je n'ai pas cherché dans tout le dépôt.
5. **La signature du test de rejeu** (`'A'.repeat(86) + '=='`) est de la bonne forme mais sans valeur, exprès : si le serveur la vérifiait, le test échouerait.

Les commandes restent pour toi : vitest sur les deux fichiers de tests ajoutés, `message-relayed.unit.test.ts` pour le serveur, puis le typecheck d'`apps/web` et d'`apps/chat`.