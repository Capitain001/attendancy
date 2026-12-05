Validé. Je lis les fichiers que je dois modifier en entier, pour les livrer complets.

Je continue : il me reste à lire la page `/local` (d'où viennent les canaux du relais), l'index et les tests de `packages/chat`, puis j'écris les fichiers.

Je termine une dernière vérification (API de l'interrupteur Internet), puis je livre tout le code.

Je livre l'étape 4 en un seul message : serveur, moteur générique, câblage de l'app, tests. Je n'ai rien exécuté, comme convenu. Les commandes à lancer sont à la fin.

Règles applicables : PRISMA-001 (`take + 1`, sans COUNT), PRISMA-002 (portée par `channel.orgId`, `deletedAt: null`), SERVICES-001 (règles pures dans `policy.ts`).

**Quatre points à connaître avant de lire**

1. **Chevauchement à 30 s au lieu de 2 min.** J'ai posé `updatedAt` explicitement à l'insertion, à l'instant du `createMany`, dans `createMessage` et `createRelayedMessage`. Le retard de visibilité devient de l'ordre de la milliseconde. Avec 2 min, une conversation active serait retéléchargée environ 12 fois, ce qui pèse sur le compteur de volume. C'est une seule constante, `BRIDGE_OVERLAP`, à remonter si vous préférez.
2. **Canaux du pont.** Ce sont les canaux de l'hôte, ceux de `useChannels` déjà calculés dans `route.tsx`. La page `/local` démarre aujourd'hui le relais sans `members`. Le relais accepte donc tout canal, et le filtrage par canal se fera quand `buildHostOptions` existera.
3. **Chemin hérité `services/chat/`.** `apps/web/src/services/chat/database/message.mutations.ts` insère encore avec `prisma.message.create`, donc `updatedAt` y vient du défaut Prisma. Il alimente le pont comme les autres insertions, mais je ne l'ai pas touché (point ouvert n° 6).
4. **`CLAUDE.md` du service `message`.** Il était vide, je le rédige.

---

## A. Serveur (`apps/web`)

```ts
//apps/web/src/services/message/constants.ts
export const MESSAGES_PAGE_SIZE = 50

// Taille de l'aperçu d'une citation : le serveur tronque, le client aussi (parent déjà chargé)
export const REPLY_PREVIEW_MAX_LENGTH = 200
export const MESSAGE_MAX_LENGTH = 4000

// Pont LAN : lecture incrémentale des messages (voir policy.ts, règle R4).
// Les durées de ce fichier sont en millisecondes.
// Une lecture rend au plus BRIDGE_PAGE_SIZE messages par canal, pour au plus BRIDGE_MAX_CHANNELS canaux.
export const BRIDGE_PAGE_SIZE = 100
export const BRIDGE_MAX_CHANNELS = 20
// Recul du curseur à chaque lecture : un message validé en retard ou une horloge d'instance
// décalée ne doivent pas être manqués. Les doublons sont écartés par id.
export const BRIDGE_OVERLAP = 30_000
```

```ts
//apps/web/src/services/message/policy.ts
//
// Règles métier PURES de l'envoi d'un message (testables sans base, sans React).
// Le serveur les applique ; l'adaptateur offline (modules/chat) en lit les codes.
// Ce fichier grandit au fil des règles rencontrées — pas d'inventaire exhaustif.

import { ERROR_CODES, type ErrorCode } from '@/config/constants'
import { BRIDGE_OVERLAP } from './constants'

// ─────────────────────────────────────────────────────────────────────────────
// Refus métier : une entrée = la réponse complète de l'action ({ error, code })
// ─────────────────────────────────────────────────────────────────────────────

export type MessageRefusal =
  | 'NOT_MEMBER'
  | 'PARENT_MISSING'
  | 'PARENT_WRONG_CHANNEL'
  | 'PARENT_DELETED'
  | 'ID_TAKEN'
  | 'SIGNATURE_MISSING'
  | 'SIGNATURE_INVALID'
  | 'SIGNATURE_KEY_UNKNOWN'

const ERRORS = {
  NOT_MEMBER: { error: 'Accès refusé au canal', code: ERROR_CODES.FORBIDDEN },
  PARENT_MISSING: { error: 'Message parent introuvable', code: ERROR_CODES.NOT_FOUND },
  PARENT_WRONG_CHANNEL: { error: 'Message parent invalide', code: ERROR_CODES.BAD_REQUEST },
  PARENT_DELETED: { error: 'Message parent supprimé', code: ERROR_CODES.BAD_REQUEST },
  ID_TAKEN: { error: 'Identifiant déjà utilisé', code: ERROR_CODES.BAD_REQUEST },
  SIGNATURE_MISSING: { error: 'Signature requise', code: ERROR_CODES.BAD_REQUEST },
  SIGNATURE_INVALID: { error: 'Signature invalide', code: ERROR_CODES.BAD_REQUEST },
  // Aucune clé enregistrée pour cet auteur : transitoire, l'appareil l'enregistre à sa connexion.
  // Même code que PARENT_MISSING, donc rejoué automatiquement par le client.
  SIGNATURE_KEY_UNKNOWN: { error: "Clé d'appareil non enregistrée", code: ERROR_CODES.NOT_FOUND },
} as const satisfies Record<MessageRefusal, { error: string; code: ErrorCode }>

export const MESSAGE = {
  ERRORS,
  // Refus qui se résorbent seuls (le parent arrivera sur le serveur plus tard).
  // Dérivé de la table : aucun code écrit une deuxième fois.
  RETRYABLE_CODES: [ERRORS.PARENT_MISSING.code],
  // Transition : un message sans signature est accepté (et stocké sans signature). Passer à
  // true le refuse (SIGNATURE_MISSING), une fois tous les clients signeurs déployés.
  SIGNATURE_REQUIRED: false as boolean,
} as const

// ─────────────────────────────────────────────────────────────────────────────
// R1 — Un parent doit exister et appartenir au même canal
// ─────────────────────────────────────────────────────────────────────────────
//
// « Manquant » est transitoire : une réponse peut viser un message que seul le
// LAN a vu et qui n'est pas encore synchronisé.

export function checkParent(
  parent: { channelId: string; deletedAt: Date | null } | null,
  channelId: string,
): MessageRefusal | null {
  if (!parent) return 'PARENT_MISSING'
  // Canal avant suppression : n'indique pas l'état d'un message d'un autre canal
  if (parent.channelId !== channelId) return 'PARENT_WRONG_CHANNEL'
  return parent.deletedAt ? 'PARENT_DELETED' : null
}

// ─────────────────────────────────────────────────────────────────────────────
// R2 — Un id déjà en base n'est un renvoi légitime que s'il décrit le même message
// ─────────────────────────────────────────────────────────────────────────────
//
// Seuls les champs IMMUABLES comptent. `content` est exclu : il peut être édité
// entre un envoi réussi (ack perdu) et son retry.

export function isReplay(
  existing: { channelId: string; parentId: string | null; user: { id: string } | null },
  wanted: { userId: string; channelId: string; parentId?: string | null },
): boolean {
  return (
    existing.user?.id === wanted.userId &&
    existing.channelId === wanted.channelId &&
    existing.parentId === (wanted.parentId ?? null)
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// R3 — createdAt est déclaré par le client : jamais fiable par défaut
// ─────────────────────────────────────────────────────────────────────────────
//
// Retenu seulement s'il est plausible (ni dans le futur, ni plus vieux que la
// limite). Sinon on ne l'utilise pas : Prisma applique @default(now()).
// Un message hors-ligne plus vieux que la limite est donc daté de sa synchro.

export const MAX_BACKDATE_MS = 7 * 86_400_000

export function isTrustedCreatedAt(createdAt: Date, now: Date): boolean {
  const t = createdAt.getTime()
  return t <= now.getTime() && t >= now.getTime() - MAX_BACKDATE_MS
}

// ─────────────────────────────────────────────────────────────────────────────
// R4 — Lecture du pont : par ordre d'ARRIVÉE sur le serveur, jamais par date déclarée
// ─────────────────────────────────────────────────────────────────────────────
//
// createdAt est déclarée par l'auteur (R3) : un message écrit hors ligne arrive avec une date
// jusqu'à 7 jours dans le passé. Un curseur sur createdAt le raterait pour tous les autres ponts.
// updatedAt est posée par le serveur à l'insertion (createMessage, createRelayedMessage) : elle
// suit l'arrivée.
//
// - R3 borne createdAt à 7 jours avant l'insertion : tout message arrivé après `since` a une
//   createdAt d'au moins since − 7 jours. Cette borne permet d'utiliser l'index [channelId, createdAt].
// - Un message validé en retard, ou une horloge d'instance décalée, peut porter un updatedAt un peu
//   avant le curseur : chaque lecture recule de BRIDGE_OVERLAP, les doublons sont écartés par id
//   (côté pont, puis côté relais).
//
// Limite : une modification change updatedAt, le message redescend (le relais l'ignore, id déjà
// connu). Propager les modifications au LAN n'est pas dans le périmètre du pont (messages seulement).
//
// `id` départage les messages arrivés au même instant quand une page est pleine ; absent, le
// curseur est un simple instant.

export type BridgeCursor = { updatedAt: Date; id?: string }

// Plus ancienne createdAt possible d'un message arrivé à partir du curseur
export const bridgeCreatedAtFloor = ({ updatedAt }: BridgeCursor): Date =>
  new Date(updatedAt.getTime() - MAX_BACKDATE_MS)

// Curseur à rendre quand tout a été lu : l'instant de DÉBUT de lecture, reculé du chevauchement
export const bridgeCaughtUp = (startedAt: Date): BridgeCursor => ({
  updatedAt: new Date(startedAt.getTime() - BRIDGE_OVERLAP),
})
```

```ts
//apps/web/src/services/message/validation.ts
import * as v from 'valibot'
import { validateWithId } from '@/utils/server/validation'
import type { CreateMessageData, UpdateMessageData } from './types'
import { BRIDGE_MAX_CHANNELS } from './constants'

// Champs partagés par l'envoi normal et l'envoi relayé : mêmes bornes, mêmes décodages.

// 4000 caractères max : borne la taille des messages stockés et relayés.
const contentField = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, 'Le message ne peut pas être vide'),
  v.maxLength(4000, 'Message trop long'),
)

// Date déclarée par le client, ISO -> Date.
const createdAtField = v.pipe(
  v.string(),
  v.isoTimestamp('Date invalide'),
  v.transform((s) => new Date(s)),
  // Garde-fou : une chaîne bien formée peut quand même donner une date invalide.
  v.check((d) => !Number.isNaN(d.getTime()), 'Date invalide'),
)

// Signature Ed25519 de l'auteur : 64 octets, soit 88 caractères en base64 avec remplissage.
// Décodée ici ; la vérification se fait dans createMessage, une fois le rejeu écarté.
const signatureField = v.pipe(
  v.string(),
  v.length(88, 'Signature invalide'),
  v.base64('Signature invalide'),
  v.transform((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))),
)

// Entrée client pour l'envoi d'un message.
//
// le client génère lui-même l'id (crypto.randomUUID()) et la
// date de rédaction. L'id est obligatoire : il sert de clé d'idempotence pour
// TOUS les envois, en ligne comme hors ligne. Renvoyer le même message après un
// timeout réseau ne crée jamais de doublon (voir createMessage).
//
// createdAt est une donnée déclarée par le client : elle est validée ici sur la
// forme, et bornée par la policy R3 (ni futur, ni trop ancienne) pour ne pas
// fausser l'ordre du canal. Absente : la base met now().
//
// Ne figurent volontairement PAS dans l'entrée : userId et orgId (issus de la
// session) ; signature : signature de l'auteur, vérifiée côté serveur.
export const createMessageSchema = v.object({
  id: v.pipe(v.string(), v.uuid('ID de message invalide')),
  createdAt: v.optional(createdAtField),
  content: contentField,
  channelId: v.pipe(v.string(), v.uuid('ID de canal invalide')),
  // Réponse dans un fil : null ou absent = message racine.
  parentId: v.optional(v.nullable(v.pipe(v.string(), v.uuid('ID parent invalide')))),
  signature: v.optional(signatureField),
} satisfies Record<keyof CreateMessageData, unknown>)

export type CreateMessageInput = v.InferInput<typeof createMessageSchema>
export type CreateMessageOutput = v.InferOutput<typeof createMessageSchema>

// Entrée d'UN message relayé par un pont (voir createRelayedMessagesAction).
//
// Deux différences avec createMessageSchema :
// - `authorId` est déclaré par le message : l'envoyeur (la session) n'est pas l'auteur, et seule
//   la signature prouve l'auteur ;
// - `signature` et `createdAt` sont OBLIGATOIRES : sans signature rien ne prouve l'auteur, et la
//   date déclarée fait partie des champs signés.
export const relayedMessageSchema = v.object({
  id: v.pipe(v.string(), v.uuid('ID de message invalide')),
  channelId: v.pipe(v.string(), v.uuid('ID de canal invalide')),
  authorId: v.pipe(v.string(), v.uuid("ID d'auteur invalide")),
  content: contentField,
  parentId: v.optional(v.nullable(v.pipe(v.string(), v.uuid('ID parent invalide')))),
  createdAt: createdAtField,
  signature: signatureField,
})

export type RelayedMessageInput = v.InferInput<typeof relayedMessageSchema>
export type RelayedMessageOutput = v.InferOutput<typeof relayedMessageSchema>

// Lot relayé : le pont envoie environ toutes les 10 s, jamais un flot illimité.
// Le schéma ne borne que le tableau : chaque message est validé à part par l'action, pour qu'un
// message mal formé ait son propre résultat d'erreur sans bloquer les autres du lot.
export const MAX_RELAYED_BATCH = 100

export const relayedBatchSchema = v.pipe(
  v.array(v.unknown(), 'Lot invalide'),
  v.maxLength(MAX_RELAYED_BATCH, 'Lot trop grand'),
)

export type RelayedBatchInput = v.InferInput<typeof relayedBatchSchema>

// Lecture du pont (voir getBridgeMessagesAction) : un lot de canaux, chacun avec son curseur.
//
// Le curseur suit l'ARRIVÉE des messages sur le serveur (updatedAt), pas leur date déclarée : un
// message écrit hors ligne arrive avec une createdAt ancienne (policy R4). Sans curseur : première
// lecture du canal, le serveur rend l'historique récent et le curseur à utiliser ensuite.
// `id` départage les messages arrivés au même instant quand une page est pleine.
const bridgeCursorSchema = v.object({
  updatedAt: v.pipe(
    v.string(),
    v.isoTimestamp('Date de curseur invalide'),
    v.transform((s) => new Date(s)),
    v.check((d) => !Number.isNaN(d.getTime()), 'Date de curseur invalide'),
  ),
  id: v.optional(v.pipe(v.string(), v.uuid('ID de curseur invalide'))),
})

export const getBridgeMessagesSchema = v.object({
  channels: v.pipe(
    v.array(
      v.object({
        channelId: v.pipe(v.string(), v.uuid('ID de canal invalide')),
        cursor: v.optional(bridgeCursorSchema),
      }),
      'Lot invalide',
    ),
    v.minLength(1, 'Lot vide'),
    v.maxLength(BRIDGE_MAX_CHANNELS, 'Trop de canaux'),
  ),
})

export type GetBridgeMessagesInput = v.InferInput<typeof getBridgeMessagesSchema>
export type GetBridgeMessagesOutput = v.InferOutput<typeof getBridgeMessagesSchema>

export const updateMessageDataSchema = v.object({
  content: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.minLength(1, 'Le message ne peut pas être vide'),
      v.maxLength(4000, 'Message trop long'),
    ),
  ),
} satisfies Record<keyof UpdateMessageData, unknown>)

export type UpdateMessageDataInput = v.InferInput<typeof updateMessageDataSchema>
export type UpdateMessageDataOutput = v.InferOutput<typeof updateMessageDataSchema>

export const updateMessageSchema = validateWithId('messageId', updateMessageDataSchema)

export type UpdateMessageInput = v.InferInput<typeof updateMessageSchema>
export type UpdateMessageOutput = v.InferOutput<typeof updateMessageSchema>

export const getMessagesSchema = v.object({
  channelId: v.pipe(v.string(), v.uuid('ID de canal invalide')),
})

export type GetMessagesInput = v.InferInput<typeof getMessagesSchema>
export type GetMessagesOutput = v.InferOutput<typeof getMessagesSchema>


export const getOlderMessagesSchema = v.object({
  channelId: v.pipe(v.string(), v.uuid('ID de canal invalide')),
  // Curseur composite (createdAt, id) : le message le plus ancien déjà chargé
  before: v.object({
    createdAt: v.pipe(
      v.string(),
      v.isoTimestamp('Date de curseur invalide'),
      v.transform((s) => new Date(s)),
      v.check((d) => !Number.isNaN(d.getTime()), 'Date de curseur invalide'),
    ),
    id: v.pipe(v.string(), v.uuid('ID de curseur invalide')),
  }),
})

export type GetOlderMessagesInput = v.InferInput<typeof getOlderMessagesSchema>
export type GetOlderMessagesOutput = v.InferOutput<typeof getOlderMessagesSchema>
```

```ts
//apps/web/src/services/message/database/message.bridge.ts
import type { Prisma } from '@/generated/prisma/browser'
import { prisma } from '@/lib/prisma'
import { BRIDGE_PAGE_SIZE, MESSAGES_PAGE_SIZE } from '../constants'
import { bridgeCaughtUp, bridgeCreatedAtFloor, type BridgeCursor } from '../policy'

// Lecture des messages d'un canal pour un pont (voir policy R4 : ordre d'ARRIVÉE, pas date déclarée).
//
// Pas de "use cache" : un pont lit à chaque cycle, et une page ne doit ni être périmée ni
// contenir un message tout juste supprimé.
//
// Sélection dédiée : l'auteur (userId), la signature et la date, que le LAN garde telles quelles.
// Forme Prisma brute, sauf la signature : un Bytes ne survit pas au JSON du RPC, elle sort en
// base64 (la forme que reçoit createRelayedMessagesAction).
export const bridgeSelect = {
  id: true,
  channelId: true,
  userId: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  parentId: true,
  signature: true,
  user: { select: { firstName: true, lastName: true } },
} as const satisfies Prisma.MessageSelect

type BridgeRow = Prisma.MessageGetPayload<{ select: typeof bridgeSelect }>

function toBridgeDto({ signature, ...row }: BridgeRow) {
  return { ...row, signature: signature ? Buffer.from(signature).toString('base64') : null }
}

// Sans curseur : les MESSAGES_PAGE_SIZE derniers (par date, comme le chat), du plus ancien au plus
// récent, et le curseur à utiliser ensuite. Avec curseur : les messages ARRIVÉS depuis, du plus
// ancien au plus récent, BRIDGE_PAGE_SIZE au plus ; `more` = la page est pleine, relire tout de suite.
//
// Exclus : les messages supprimés, et ceux sans auteur (compte supprimé) qu'aucune enveloppe ne
// peut porter. orgId : scoping par la relation du canal (le modèle n'a pas de colonne orgId).
// L'appartenance de l'appelant au canal est vérifiée par l'action, avant cet appel.
export async function getBridgeMessages(channelId: string, orgId: string, cursor?: BridgeCursor) {
  // Pris AVANT la lecture : un message inséré pendant la lecture reste couvert par le chevauchement
  const startedAt = new Date()
  const base = {
    channelId,
    deletedAt: null,
    userId: { not: null },
    channel: { orgId },
  } satisfies Prisma.MessageWhereInput

  if (!cursor) {
    const rows = await prisma.message.findMany({
      where: base,
      select: bridgeSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAGE_SIZE,
    })
    return { items: rows.reverse().map(toBridgeDto), more: false, next: bridgeCaughtUp(startedAt) }
  }

  const after: Prisma.MessageWhereInput = cursor.id
    ? { OR: [{ updatedAt: { gt: cursor.updatedAt } }, { updatedAt: cursor.updatedAt, id: { gt: cursor.id } }] }
    : { updatedAt: { gte: cursor.updatedAt } }

  const rows = await prisma.message.findMany({
    where: { ...base, createdAt: { gte: bridgeCreatedAtFloor(cursor) }, ...after },
    select: bridgeSelect,
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
    take: BRIDGE_PAGE_SIZE + 1, // +1 : détecte la page suivante sans count(*)
  })
  const more = rows.length > BRIDGE_PAGE_SIZE
  const page = rows.slice(0, BRIDGE_PAGE_SIZE)
  const last = page[page.length - 1]
  return {
    items: page.map(toBridgeDto),
    more,
    // Page pleine : on reprend après le dernier lu. Sinon tout est lu : instant de début, reculé.
    next: more && last ? { updatedAt: last.updatedAt, id: last.id } : bridgeCaughtUp(startedAt),
  }
}
```

```ts
//apps/web/src/services/message/database/index.ts
export * from './message.queries'
export * from './message.mutations'
export * from './message.relayed'
export * from './message.bridge'
```

```ts
//apps/web/src/services/message/actions/index.ts
export * from './message.queries'
export * from './message.mutations'
export * from './message.relayed'
export * from './message.bridge'
```

```ts
//apps/web/src/services/message/actions/message.bridge.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS, ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import { isChannelMember } from '@/services/channel-member/server'
import { getBridgeMessagesSchema } from '../validation'
import type { GetBridgeMessagesInput } from '../validation'
import { getBridgeMessages } from '../database'
import { MESSAGE } from '../policy'

// Lecture du pont : les messages que le serveur a reçus, pour les redistribuer au LAN.
// L'organisation et l'identité viennent de la session ; chaque canal doit être visible de la
// session (membre du canal, de son organisation).
//
// Un lot refusé en bloc (non authentifié, lot invalide) renvoie { error, code }. Sinon { data } :
// un résultat par canal, dans l'ordre d'envoi, soit ses messages, soit son refus ({ error, code }).
// Un canal refusé ou en erreur n'arrête pas les autres.
export async function getBridgeMessagesAction(input: GetBridgeMessagesInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error, code: auth.code }
  const { user, orgId } = auth.data

  const parsed = v.safeParse(getBridgeMessagesSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION }
  }

  const results = await Promise.all(
    parsed.output.channels.map(async ({ channelId, cursor }) => {
      try {
        if (!(await isChannelMember({ channelId, userId: user.id, orgId }))) {
          return { channelId, ...MESSAGE.ERRORS.NOT_MEMBER }
        }
        return { channelId, ...(await getBridgeMessages(channelId, orgId, cursor)) }
      } catch (e) {
        return { channelId, ...buildError(e) }
      }
    }),
  )
  return { data: results }
}
```

```ts
//apps/web/src/services/message/database/message.mutations.ts
import { prisma } from '@/lib/prisma'
import { tryConstraint } from '@/utils/server/prisma'
import { AppError } from '@/utils/server/error'
import { invalidateEvent } from '@/cache/server/graph'
import { isChannelMember } from '@/services/channel-member/server'
import { ERRORS, ERROR_CODES } from '@/config'
import type { CreateMessageOutput, UpdateMessageDataOutput } from '../validation'
import { findOwn, messageSelect, toMessageDto } from './message.queries'
import { checkParent, isTrustedCreatedAt, MESSAGE, type MessageRefusal } from '../policy'
import { checkSignature } from './message.signature'

// Enregistre un message de façon idempotente.
//
// Pourquoi : un client (en ligne ou hors ligne) renvoie ses messages jusqu'à
// confirmation. Rejouer le même id (même auteur, même canal) ne crée donc pas de
// doublon : la base ignore l'insert (ON CONFLICT DO NOTHING) et on répond succès
// avec created: false. Le contenu et la date du rejeu sont ignorés : la ligne
// d'origine fait foi.
//
// Le client connaît déjà son message et son auteur : on renvoie l'id, created
// et createdAt (pour aligner le cache et la diffusion temps réel sur l'heure retenue).
//
//   { id, created: true, createdAt }  -> nouvelle insertion, cache invalidé
//   { id, created: false, createdAt } -> déjà existant, date d'origine retournée
//
// L'id est fourni par le client (obligatoire, validé en amont).
// userId et orgId viennent de la session, jamais de l'entrée client.
//
// Appartenance : la session doit être membre du canal (isChannelMember vérifie aussi que le
// canal est de son organisation et non supprimé). Contrôlée en premier : un non-membre ne
// apprend rien sur le parent ni sur la signature.
//
// Signature : vérifiée avant l'insertion (parent d'abord, puis signature). Un message déjà
// enregistré n'est jamais refusé pour cela : un rejeu passe même si l'appareil a été révoqué
// entre-temps (ou si l'auteur a quitté le canal). Une signature valide est stockée avec le
// message ; absente, elle reste null.
//
// createMany est utilisé uniquement parce que c'est le seul create* de Prisma
// qui supporte skipDuplicates.
//
// Cache : invalidé seulement si une ligne a réellement été insérée. Un rejeu
// ne change rien au contenu du canal.
export async function createMessage({
  orgId,
  ...data
}: CreateMessageOutput & { userId: string; orgId: string }) {
  const now = new Date()
  // R3 : la date du client n'est retenue que si elle est plausible, sinon heure du serveur
  const createdAt = data.createdAt && isTrustedCreatedAt(data.createdAt, now) ? data.createdAt : now

  // Un rejeu légitime passe d'abord (ack perdu, parent supprimé ou appareil révoqué entre-temps)
  const refuse = async (refusal: MessageRefusal) => {
    const own = await findOwn(data)
    if (own) return { id: data.id, created: false, createdAt: own.createdAt }
    const e = MESSAGE.ERRORS[refusal]
    throw new AppError({ message: e.error, code: e.code })
  }

  if (!(await isChannelMember({ channelId: data.channelId, userId: data.userId, orgId }))) {
    return refuse('NOT_MEMBER')
  }

  if (data.parentId) {
    const parent = await prisma.message.findUnique({
      where: { id: data.parentId },
      select: { channelId: true, deletedAt: true },
    })
    const refusal = checkParent(parent, data.channelId)
    if (refusal) return refuse(refusal)
  }

  // data.createdAt (avant plafonnement) : c'est la date que le client a signée
  const signatureRefusal = await checkSignature(data)
  if (signatureRefusal) return refuse(signatureRefusal)

  // updatedAt posé ici, explicitement, à l'instant de l'insertion : le pont lit les messages par
  // ordre d'arrivée (policy R4). Il ne dépend donc pas d'un défaut de l'ORM, et createdAt (déclarée
  // par le client, R3) ne le remplace pas.
  const { count } = await tryConstraint(
    prisma.message.createMany({ data: [{ ...data, createdAt, updatedAt: new Date() }], skipDuplicates: true }),
  )
  if (count > 0) {
    await invalidateEvent('MESSAGE_CREATED', orgId, data.channelId)
    return { id: data.id, created: true, createdAt }
  }

  // Rejeu : la ligne d'origine fait foi, date comprise
  const own = await findOwn(data)
  if (!own) throw new AppError({ message: ERRORS.UNIQUE.ID, code: ERROR_CODES.CONFLICT })
  return { id: data.id, created: false, createdAt: own.createdAt }
}

// Seul l'auteur peut modifier son message 
export async function updateMessage(messageId: string, userId: string, data: UpdateMessageDataOutput) {
  const row = await tryConstraint(
    prisma.message.update({
      // deletedAt: null : un message supprimé n'est plus modifiable
      where: { id: messageId, userId, deletedAt: null },
      data: {
        content: data.content,
        // Posé uniquement ici : c'est la version de référence des éditions
        ...(data.content !== undefined && { editedAt: new Date() }),
      },
      select: messageSelect,
    })
  )
  return toMessageDto(row)
}

// Soft delete
// Seul l'auteur peut le supprimer.
export async function removeMessage(messageId: string, userId: string) {
  return prisma.message.update({
    where: { id: messageId, userId },
    data: { deletedAt: new Date() },
    select: { id: true },
  })
}
```

```ts
//apps/web/src/services/message/database/message.relayed.ts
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
// Un rejeu légitime passe avant tout refus (appareil révoqué, auteur sorti du canal...).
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

  const refuse = async (refusal: MessageRefusal) => {
    const replay = await findReplay()
    if (replay) return { id, created: false, createdAt: replay.createdAt }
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

  // Doublon : succès seulement si c'est le même message du même auteur, sinon conflit
  const replay = await findReplay()
  if (!replay) throw new AppError({ message: MESSAGE.ERRORS.ID_TAKEN.error, code: MESSAGE.ERRORS.ID_TAKEN.code })
  return { id, created: false, createdAt: replay.createdAt }
}
```

```ts
//apps/web/src/lib/rpc/actions.ts
import {
  getSchedulesAction,
  createScheduleAction,
  updateScheduleAction,
  deleteScheduleAction,
  restoreScheduleAction,
  getScheduleDaysAction,
  getTeacherSchedulesAction,
  getTeacherDailyScheduleAction,
  getTeacherNextScheduleAction,
} from "@/services/schedule";
import { getStudentScheduleAction } from "@/services/student";
import {
  getPlanningResourcesAction,
  getOrgPlanningResourcesAction,
  checkConflictsAction,
  checkAvailabilityAction,
} from "@/services/planning";
import { getClassesAction, getPersonalClassesAction } from "@/services/class";
import { registerDeviceAction, endSessionAction } from "@/services/device";
import {
  getCurrentUserAction,
  signupPersonalDesktopAction,
} from "@/services/auth";
import {
  getNotifications,
  getUnread,
  getUnreadCount,
  markNotificationAsRead,
  markAllRead,
  deleteNotification,
  notifyChannelMembersAction,
} from "@/services/notification";
import {
  getMessagesAction,
  getOlderMessagesAction,
  createMessageAction,
  createRelayedMessagesAction,
  getBridgeMessagesAction,
  updateMessageAction,
  removeMessageAction,
} from "@/services/message";
import {
  startSessionAction,
  completeSessionAction,
  generateTokenAction,
} from "@/services/session";
import {
  getScheduleAttendancesAction,
  confirmAttendanceAction,
  confirmAllAttendancesAction,
} from "@/services/attendance";
import {
  getChannelMuteByUserAction,
  updateChannelMuteByUserAction,
} from "@/services/channel-member";
import {
  getChannelsAction,
  getChannelAction,
  createChannelAction,
  updateChannelAction,
  removeChannelAction,
} from "@/services/channel";

// les server action sont réexportées côté frontend sous une couche d'API,
// on conserve le même typage et la même syntaxe bien que le moteur fasse un appel réseau
// ce qui facilite la réutilisation des composants et hooks partagés.

export const ACTIONS = {
  getSchedulesAction,
  createScheduleAction,
  updateScheduleAction,
  deleteScheduleAction,
  restoreScheduleAction,
  getScheduleDaysAction,
  getTeacherSchedulesAction,
  getTeacherDailyScheduleAction,
  getTeacherNextScheduleAction,
  getStudentScheduleAction,
  getPlanningResourcesAction,
  getOrgPlanningResourcesAction,
  checkConflictsAction,
  checkAvailabilityAction,
  getClassesAction,
  getPersonalClassesAction,
  registerDeviceAction,
  endSessionAction,
  getCurrentUserAction,
  signupPersonalDesktopAction,
  getNotifications,
  getUnread,
  getUnreadCount,
  markNotificationAsRead,
  markAllRead,
  deleteNotification,
  notifyChannelMembersAction,
  getMessagesAction,
  getOlderMessagesAction,
  createMessageAction,
  createRelayedMessagesAction,
  getBridgeMessagesAction,
  updateMessageAction,
  removeMessageAction,
  startSessionAction,
  completeSessionAction,
  generateTokenAction,
  getScheduleAttendancesAction,
  confirmAttendanceAction,
  confirmAllAttendancesAction,
  getChannelMuteByUserAction,
  updateChannelMuteByUserAction,
  getChannelsAction,
  getChannelAction,
  createChannelAction,
  updateChannelAction,
  removeChannelAction,
} as const;
```

```md
<!-- apps/web/src/services/message/CLAUDE.md -->

# Service `message`

## Rôle

Possède le modèle `Message` : envoi idempotent, messages relayés par un pont LAN, lecture du chat
et lecture incrémentale du pont. Un message appartient à un canal (`channel-member` possède
l'appartenance) et à un auteur.

## Fichiers

| Fichier | Responsabilité |
| --- | --- |
| `policy.ts` | Règles PURES : refus (`MESSAGE.ERRORS`), R1 parent, R2 rejeu, R3 date déclarée, R4 lecture du pont |
| `validation.ts` | Schémas Valibot : envoi, message relayé (+ lot), lecture du pont, édition, lectures du chat |
| `constants.ts` | Pages du chat ; constantes du pont (`BRIDGE_*`, durées en millisecondes) |
| `actions/message.queries.ts` | `getMessagesAction`, `getOlderMessagesAction` (chat) |
| `actions/message.mutations.ts` | Envoi, édition, suppression |
| `actions/message.relayed.ts` | `createRelayedMessagesAction` : messages d'un autre auteur, remontés par un pont |
| `actions/message.bridge.ts` | `getBridgeMessagesAction` : messages reçus, descendus par un pont vers le LAN |
| `database/message.signature.ts` | Vérification Ed25519 contre les clés non révoquées de l'auteur |
| `database/message.bridge.ts` | Lecture par ordre d'arrivée (`updatedAt`), signature rendue en base64 |

## Invariants

- Le serveur est la vérité ; le LAN reste du « au mieux ». Un message garde son id (anti-doublons)
  et son auteur d'origine : le pont n'est jamais une identité d'auteur.
- `createdAt` est déclarée par l'auteur (R3) et ne sert jamais de curseur de synchronisation.
  `updatedAt` est posée EXPLICITEMENT à l'insertion par `createMessage` et `createRelayedMessage` :
  le pont en dépend (R4). Toute nouvelle voie d'insertion doit faire de même.
- La lecture du pont recule de `BRIDGE_OVERLAP` et borne `createdAt` à 7 jours avant le curseur
  (index `[channelId, createdAt]`). Les doublons sont écartés par id, côté pont puis côté relais.
- Un message sans auteur (`userId` null) ou supprimé ne descend jamais.
- Signature : un message relayé est refusé sans signature valide de son auteur ; un rejeu d'un
  message déjà enregistré passe toujours.
- Chaque action vérifie l'appartenance au canal de la session ; `orgId` vient de la session.

## Points d'extension

- ⚠ `MESSAGE.SIGNATURE_REQUIRED` : passer à `true` quand tous les clients signent.
- ⚠ Propagation des modifications et suppressions au LAN : hors périmètre du pont (messages seulement).
```

## B. Moteur générique (`packages/chat`)

```ts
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
```

```ts
//packages/chat/src/index.ts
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
export { createBridgeDown } from './bridge-down'
export type {
  BridgeDown,
  BridgeDownDeps,
  BridgeEvent,
  BridgeOutcome,
  BridgePage,
  BridgeRequest,
} from './bridge-down'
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

## C. App `apps/chat`

```ts
//apps/chat/src/lan/bridge-map.ts
import type { BridgeOutcome, Envelope } from '@attendancy/chat'

// Traduction de la réponse de getBridgeMessagesAction vers le moteur du pont (packages/chat).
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
```

```ts
//apps/chat/src/lan/bridge.ts
import { createBridgeDown, type BridgeDown } from '@attendancy/chat'
import { isInternetEnabled, subscribeInternet } from '@attendancy/cache'
import { getBridgeMessagesAction } from '@/services/message/actions'
import { MESSAGE } from '@/services/message/policy'
import { tauriHostRelayed } from '../native/host'
import { toOutcomes, type BridgeCursor } from './bridge-map'

// Pont LAN, sens descendant : branche le moteur générique (packages/chat) sur le serveur central
// (getBridgeMessagesAction) et sur le relais de l'hôte (lan_host_post_relayed).
// Store hors React, comme session.ts : un seul pont à la fois.
//
// Le pont suit la vie du relais d'une séance /local (voir LocalHostProvider). Le salon autonome
// /lan est exclu : pas de compte, donc rien à lire sur le serveur.
// Il s'arrête de lui-même quand Internet est désactivé, et reprend quand il revient.
// L'activation par l'utilisateur et le compteur de volume viennent à l'étape suivante.

let current: BridgeDown | null = null

// `channels` : relue à chaque cycle (les canaux de l'hôte). Rend la fonction d'arrêt.
export function startBridge(channels: () => string[]): () => void {
  current?.stop()
  const bridge = createBridgeDown<BridgeCursor>({
    channels,
    fetch: async (requests) => {
      const res = await getBridgeMessagesAction({
        channels: requests.map(({ channelId, cursor }) => ({ channelId, cursor })),
      })
      // Lot refusé en bloc (session expirée...) : la lecture entière échoue, nouvel essai plus tard
      if (!('data' in res) || !res.data) throw new Error('error' in res ? res.error : 'Réponse vide')
      return toOutcomes(res.data, MESSAGE.ERRORS.NOT_MEMBER.code)
    },
    post: tauriHostRelayed.postRelayed,
    internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
    onEvent: (e) => {
      if (e.kind === 'fetch_failed' || e.kind === 'channel_failed' || e.kind === 'stopped') {
        console.warn('Pont LAN :', e)
      }
    },
  })
  current = bridge
  bridge.start()
  return () => {
    bridge.stop()
    if (current === bridge) current = null
  }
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
    const stopBridge = startBridge(() => channelIdsRef.current)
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

```tsx
//apps/chat/src/routes/_app/route.tsx
import { useMemo } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import WebSocket from "@tauri-apps/plugin-websocket";
import { createDeviceSigner, requireAuth, useAuthUser } from "@attendancy/auth";
import { toPresenceUser } from "@attendancy/user";
import { createTauriWebSocketCtor } from "@attendancy/chat";
import { ChatSyncProvider } from "@/modules/chat";
import { useChannels } from "@/hooks/data/channels/useChannels";
import { LocalHostProvider } from "../../native/LocalHostProvider";

export const Route = createFileRoute("/_app")({
  beforeLoad: requireAuth,
  component: AppLayout,
});

// Dans l'app Tauri, le LAN passe par le plugin natif. Hors Tauri (vite seul, en développement),
// on garde le WebSocket du navigateur.
const webSocketImpl = isTauri() ? createTauriWebSocketCtor(WebSocket) : undefined;

function AppLayout() {
  const user = useAuthUser();
  // Même identité tant que l'utilisateur ne change pas : ChatSyncProvider ne relance rien
  const presenceUser = useMemo(
    () => (user ? toPresenceUser(user) : null),
    [user],
  );
  // Un signeur par utilisateur : chaque compte signe avec sa propre clé (jamais celle d'un autre
  // compte de l'appareil). Même identité tant que l'id ne change pas, comme presenceUser.
  // Le salon LAN pur (/lan) est hors de ce layout : il ne signe pas.
  const userId = presenceUser?.id;
  const deviceSigner = useMemo(
    () => (userId ? createDeviceSigner(userId) : undefined),
    [userId],
  );
  const { data } = useChannels({ enabled: !!presenceUser });
  const channelIds = useMemo(
    () => data.items.map((c) => c.id),
    [data.items],
  );

  // Local et immédiat : seulement le temps que la session se résolve, jamais le réseau
  if (!presenceUser) return null;

  return (
    <ChatSyncProvider user={presenceUser} channelIds={channelIds} webSocketImpl={webSocketImpl} sign={deviceSigner}>
      {/* Le transport local de l'hôte suit la vie du relais, pas celle de la page /local.
          Le pont (serveur → relais) aussi : il lit les canaux de l'hôte. */}
      <LocalHostProvider userId={presenceUser.id} channelIds={channelIds}>
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </LocalHostProvider>
    </ChatSyncProvider>
  );
}
```

## D. Tests

```ts
//packages/chat/tests/bridge-down.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeDown,
  type BridgeDownDeps,
  type BridgeEvent,
  type BridgeOutcome,
  type BridgeRequest,
} from '../src/bridge-down'
import type { Envelope } from '../src/types'

const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const C3 = '33333333-3333-4333-8333-333333333333'
const INTERVAL = 10_000

const env = (id: string, channelId = C1): Envelope => ({
  v: 1,
  id,
  channelId,
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
})

// Le curseur du test est un entier
type Cursor = number
const page = (items: Envelope[], next: Cursor, more = false) => ({ items, next, more })

function setup(options: Partial<BridgeDownDeps<Cursor>> & { channels?: string[] } = {}) {
  const { channels, ...rest } = options
  let enabled = true
  const listeners = new Set<() => void>()
  const requests: BridgeRequest<Cursor>[][] = []
  const events: BridgeEvent[] = []
  const posted: string[] = []

  // Comportement par défaut : canaux vides, tout insertion est nouvelle. Remplaçable par test.
  const behavior = {
    fetch: async (reqs: BridgeRequest<Cursor>[]): Promise<BridgeOutcome<Cursor>[]> =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) })),
    post: async (e: Envelope): Promise<boolean> => {
      posted.push(e.id)
      return true
    },
  }

  let channelIds = channels ?? [C1]
  const bridge = createBridgeDown<Cursor>({
    channels: () => channelIds,
    fetch: (reqs) => {
      requests.push(reqs)
      return behavior.fetch(reqs)
    },
    post: (e) => behavior.post(e),
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
    interval: INTERVAL,
    maxInterval: 60_000,
    batchSize: 2,
    maxChain: 3,
    onEvent: (e) => events.push(e),
    ...rest,
  })

  return {
    bridge,
    behavior,
    requests,
    events,
    posted,
    setChannels: (ids: string[]) => {
      channelIds = ids
    },
    setInternet: (on: boolean) => {
      enabled = on
      listeners.forEach((cb) => cb())
    },
  }
}

// Laisse les promesses en cours se résoudre, puis avance l'horloge simulée
const flush = async () => {
  for (let i = 0; i < 25; i++) await Promise.resolve()
}
const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

describe('descente du pont', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("lit chaque canal sans curseur d'abord, puis avec le curseur rendu", async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], (r.cursor ?? 0) + 1) }))

    t.bridge.start()
    await tick()
    expect(t.requests).toEqual([[{ channelId: C1, cursor: undefined }]])

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C1, cursor: 1 }])

    await tick(INTERVAL)
    expect(t.requests[2]).toEqual([{ channelId: C1, cursor: 2 }])
    t.bridge.stop()
  })

  it('insère les messages dans le relais et compte nouveaux et déjà connus', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env('a'), env('b'), env('c')], 3) }))
    t.behavior.post = async (e) => {
      t.posted.push(e.id)
      return e.id !== 'b' // b est déjà connu du relais
    }

    t.bridge.start()
    await tick()

    expect(t.posted).toEqual(['a', 'b', 'c'])
    expect(t.events).toContainEqual({ kind: 'cycle', channels: 1, fetched: 3, posted: 2, known: 1, skipped: 0 })
    t.bridge.stop()
  })

  it('un message refusé pour son contenu est sauté et le curseur avance', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env('a'), env('b'), env('c')], 5) }))
    t.behavior.post = async (e) => {
      t.posted.push(e.id)
      if (e.id === 'b') throw { code: 'bad_content' }
      return true
    }

    t.bridge.start()
    await tick()
    expect(t.posted).toEqual(['a', 'b', 'c'])
    expect(t.events).toContainEqual({ kind: 'cycle', channels: 1, fetched: 3, posted: 2, known: 0, skipped: 1 })

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C1, cursor: 5 }])
    t.bridge.stop()
  })

  it('un refus inconnu garde le curseur du canal et laisse les autres canaux avancer', async () => {
    const t = setup({ channels: [C1, C2] })
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) =>
        r.channelId === C1
          ? { channelId: C1, page: page([env('a'), env('b'), env('c')], 5) }
          : { channelId: C2, page: page([env('d', C2)], 7) },
      )
    t.behavior.post = async (e) => {
      t.posted.push(e.id)
      if (e.id === 'b') throw new Error('boom')
      return true
    }

    t.bridge.start()
    await tick()
    expect(t.posted).toEqual(['a', 'b', 'd']) // c n'est pas tenté : la page de C1 est abandonnée
    expect(t.events).toContainEqual({ kind: 'channel_failed', channelId: C1, reason: 'boom' })

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([
      { channelId: C1, cursor: undefined }, // curseur gardé : C1 est relu depuis le début
      { channelId: C2, cursor: 7 }, // C2 a avancé
    ])
    t.bridge.stop()
  })

  it("un canal refusé par le serveur (not_member) n'est plus demandé", async () => {
    const t = setup({ channels: [C1, C2] })
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) =>
        r.channelId === C1 ? { channelId: C1, error: 'not_member' } : { channelId: C2, page: page([], 1) },
      )

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'channel_parked', channelId: C1 })

    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C2, cursor: 1 }])
    t.bridge.stop()
  })

  it("un canal refusé par le relais (not_member) n'est plus demandé", async () => {
    const t = setup({ channels: [C1, C2] })
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env(`m-${r.channelId}`, r.channelId)], 1) }))
    t.behavior.post = async (e) => {
      if (e.channelId === C1) throw { code: 'not_member' }
      t.posted.push(e.id)
      return true
    }

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'channel_parked', channelId: C1 })

    await tick(INTERVAL)
    expect(t.requests[1]!.map((r) => r.channelId)).toEqual([C2])
    t.bridge.stop()
  })

  it("relais fermé (NotRunning) : le pont s'arrête", async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([env('a')], 1) }))
    t.behavior.post = async () => {
      throw { code: 'NotRunning' }
    }

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'stopped', reason: 'not_running' })

    await tick(INTERVAL * 10)
    expect(t.requests).toHaveLength(1)
  })

  it('page pleine : relit tout de suite, dans la limite de maxChain', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], 1, true) }))

    t.bridge.start()
    for (let i = 0; i < 10; i++) await tick()
    // Une lecture, puis maxChain (3) lectures immédiates : on attend ensuite l'intervalle
    expect(t.requests).toHaveLength(4)

    await tick(INTERVAL)
    expect(t.requests).toHaveLength(5)
    t.bridge.stop()
  })

  it('échec de lecture : recul, puis reprise au rythme normal', async () => {
    const t = setup()
    let calls = 0
    t.behavior.fetch = async (reqs) => {
      calls += 1
      if (calls <= 2) throw new Error('hors ligne')
      return reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) }))
    }

    t.bridge.start()
    await tick()
    expect(t.events).toContainEqual({ kind: 'fetch_failed', reason: 'hors ligne', delay: 20_000 })

    await tick(19_999)
    expect(t.requests).toHaveLength(1)
    await tick(1)
    expect(t.requests).toHaveLength(2)
    expect(t.events).toContainEqual({ kind: 'fetch_failed', reason: 'hors ligne', delay: 40_000 })

    await tick(40_000)
    expect(t.requests).toHaveLength(3) // réussie

    await tick(INTERVAL) // retour au rythme normal
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('Internet coupé : aucune lecture ; rétabli : lecture immédiate', async () => {
    const t = setup()
    t.setInternet(false)

    t.bridge.start()
    await tick(INTERVAL * 3)
    expect(t.requests).toHaveLength(0)

    t.setInternet(true)
    await tick()
    expect(t.requests).toHaveLength(1)

    t.setInternet(false)
    await tick(INTERVAL * 5)
    expect(t.requests).toHaveLength(1)
    t.bridge.stop()
  })

  it("stop pendant une lecture en vol : rien n'est inséré ensuite", async () => {
    const t = setup()
    let release!: (outcomes: BridgeOutcome<Cursor>[]) => void
    t.behavior.fetch = () => new Promise((resolve) => (release = resolve))

    t.bridge.start()
    await tick()
    expect(t.requests).toHaveLength(1)

    t.bridge.stop()
    release([{ channelId: C1, page: page([env('a')], 1) }])
    await tick(INTERVAL * 3)

    expect(t.posted).toEqual([])
    expect(t.requests).toHaveLength(1)
  })

  it('les canaux sont lus par lots de batchSize', async () => {
    const t = setup({ channels: [C1, C2, C3] })

    t.bridge.start()
    await tick()

    expect(t.requests).toHaveLength(2)
    expect(t.requests[0]!.map((r) => r.channelId)).toEqual([C1, C2])
    expect(t.requests[1]!.map((r) => r.channelId)).toEqual([C3])
    t.bridge.stop()
  })

  it("un nouveau start repart de l'historique initial", async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) => ({ channelId: r.channelId, page: page([], 5) }))

    t.bridge.start()
    await tick()
    await tick(INTERVAL)
    expect(t.requests[1]).toEqual([{ channelId: C1, cursor: 5 }])

    t.bridge.stop()
    t.bridge.start()
    await tick()
    expect(t.requests[2]).toEqual([{ channelId: C1, cursor: undefined }])
    t.bridge.stop()
  })
})
```

```ts
//apps/chat/src/lan/__tests__/bridge-map.test.ts
import { describe, expect, it } from 'vitest'
import { toCursor, toEnvelope, toOutcomes, type BridgeMessageRow } from '../bridge-map'

const row = (over: Partial<BridgeMessageRow> = {}): BridgeMessageRow => ({
  id: 'm1',
  channelId: 'c1',
  userId: 'u1',
  content: 'Bonjour',
  createdAt: '2026-12-05T10:00:00.000Z',
  parentId: null,
  signature: 'c2ln',
  user: { firstName: 'Ada', lastName: 'Lovelace' },
  ...over,
})

describe('pont : traduction de la réponse du serveur', () => {
  it('rend un message en enveloppe : auteur, nom, date ISO, signature', () => {
    expect(toEnvelope(row({ parentId: 'p1' }))).toEqual({
      v: 1,
      id: 'm1',
      channelId: 'c1',
      authorId: 'u1',
      authorName: 'Ada Lovelace',
      content: 'Bonjour',
      parentId: 'p1',
      createdAt: '2026-12-05T10:00:00.000Z',
      sig: 'c2ln',
    })
  })

  it('un message sans signature garde sig null, sans nom il garde authorName null', () => {
    const e = toEnvelope(row({ signature: null, user: { firstName: null, lastName: null } }))
    expect(e).toMatchObject({ sig: null, authorName: null })
  })

  it('ignore un message sans auteur', () => {
    expect(toEnvelope(row({ userId: null, user: null }))).toBeNull()
  })

  it('accepte des dates déjà converties en Date', () => {
    const e = toEnvelope(row({ createdAt: new Date('2026-12-05T10:00:00.000Z') }))
    expect(e?.createdAt).toBe('2026-12-05T10:00:00.000Z')
  })

  it("le curseur garde l'id seulement quand il y en a un", () => {
    const d = new Date('2026-12-05T10:00:00.000Z')
    expect(toCursor({ updatedAt: d })).toEqual({ updatedAt: '2026-12-05T10:00:00.000Z' })
    expect(toCursor({ updatedAt: d, id: 'x' })).toEqual({ updatedAt: '2026-12-05T10:00:00.000Z', id: 'x' })
  })

  it("traduit le refus d'appartenance et garde les autres erreurs", () => {
    const outcomes = toOutcomes(
      [
        { channelId: 'c1', error: 'Accès refusé au canal', code: 'FORBIDDEN' },
        { channelId: 'c2', error: 'Erreur serveur', code: 'SERVER_ERROR' },
      ],
      'FORBIDDEN',
    )
    expect(outcomes).toEqual([
      { channelId: 'c1', error: 'not_member' },
      { channelId: 'c2', error: 'Erreur serveur' },
    ])
  })

  it('une page garde ses messages (sans ceux sans auteur), more et le curseur', () => {
    const [outcome] = toOutcomes(
      [
        {
          channelId: 'c1',
          items: [row({ id: 'a' }), row({ id: 'b', userId: null, user: null }), row({ id: 'c' })],
          more: true,
          next: { updatedAt: new Date('2026-12-05T10:00:00.000Z'), id: 'c' },
        },
      ],
      'FORBIDDEN',
    )
    expect(outcome).toMatchObject({
      channelId: 'c1',
      page: { more: true, next: { updatedAt: '2026-12-05T10:00:00.000Z', id: 'c' } },
    })
    expect('page' in outcome! && outcome.page.items.map((e) => e.id)).toEqual(['a', 'c'])
  })
})
```

```ts
//apps/web/src/services/message/__tests__/message-bridge.unit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'

const { authAccess, getDeviceKeys, isChannelMember, messageFindMany, messageCreateMany, messageFindUnique, invalidateEvent } =
  vi.hoisted(() => ({
    authAccess: vi.fn(),
    getDeviceKeys: vi.fn(),
    isChannelMember: vi.fn(),
    messageFindMany: vi.fn(),
    messageCreateMany: vi.fn(),
    messageFindUnique: vi.fn(),
    invalidateEvent: vi.fn(),
  }))

vi.mock('server-only', () => ({}))
vi.mock('@/services/auth', () => ({ authAccess }))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
vi.mock('@/services/channel-member/server', () => ({ isChannelMember }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    message: {
      findMany: messageFindMany,
      createMany: messageCreateMany,
      findUnique: messageFindUnique,
    },
  },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { getBridgeMessagesAction } from '../actions/message.bridge'
import { createRelayedMessagesAction } from '../actions/message.relayed'
import { createMessage } from '../database/message.mutations'
import { BRIDGE_MAX_CHANNELS, BRIDGE_OVERLAP, BRIDGE_PAGE_SIZE, MESSAGES_PAGE_SIZE } from '../constants'
import { MAX_BACKDATE_MS, MESSAGE } from '../policy'
import { ERROR_CODES } from '@/config'

// Ids : A est l'auteur, H l'hôte du pont (la session)
const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'
const mid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`

// Horloge du test : seule Date est simulée (la signature utilise des minuteries réelles)
const NOW = new Date('2026-12-05T10:00:00.000Z')
const at = (offset: number) => new Date(NOW.getTime() + offset)

// Ligne telle que Prisma la rend avec bridgeSelect
const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: mid(n),
  channelId: CH,
  userId: A,
  content: `message ${n}`,
  createdAt: at(-n * 1000),
  updatedAt: at(n * 1000),
  parentId: null,
  signature: null,
  user: { firstName: 'Ada', lastName: 'Lovelace' },
  ...over,
})

type ChannelResult = {
  channelId: string
  items: Array<{ id: string; signature: string | null }>
  more: boolean
  next: { updatedAt: Date; id?: string }
}

async function run(channels: Array<{ channelId: string; cursor?: { updatedAt: string; id?: string } }>) {
  const res = await getBridgeMessagesAction({ channels })
  if (!('data' in res) || !res.data) throw new Error('lot refusé en bloc')
  return res.data as unknown as Array<ChannelResult | { channelId: string; error: string; code: string }>
}

const firstCall = () => messageFindMany.mock.calls[0]![0]

describe('getBridgeMessagesAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
    isChannelMember.mockResolvedValue(true)
    messageFindMany.mockResolvedValue([])
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('refuse sans session', async () => {
    authAccess.mockResolvedValue({ error: 'Non connecté', code: ERROR_CODES.UNAUTHORIZED })
    const res = await getBridgeMessagesAction({ channels: [{ channelId: CH }] })
    expect(res).toEqual({ error: 'Non connecté', code: ERROR_CODES.UNAUTHORIZED })
    expect(messageFindMany).not.toHaveBeenCalled()
  })

  it('refuse un lot invalide (vide, trop de canaux, id ou curseur mal formé)', async () => {
    const tooMany = Array.from({ length: BRIDGE_MAX_CHANNELS + 1 }, () => ({ channelId: CH }))
    const invalid = [
      { channels: [] },
      { channels: tooMany },
      { channels: [{ channelId: 'pas-un-uuid' }] },
      { channels: [{ channelId: CH, cursor: { updatedAt: 'hier' } }] },
      { channels: [{ channelId: CH, cursor: { updatedAt: NOW.toISOString(), id: 'x' } }] },
    ]
    for (const input of invalid) {
      const res = await getBridgeMessagesAction(input as never)
      expect(res).toMatchObject({ code: ERROR_CODES.VALIDATION })
    }
    expect(messageFindMany).not.toHaveBeenCalled()
  })

  it('un canal non membre est refusé sans arrêter les autres', async () => {
    isChannelMember.mockImplementation(async ({ channelId }: { channelId: string }) => channelId === CH)
    messageFindMany.mockResolvedValue([row(1)])

    const [ok, refused] = await run([{ channelId: CH }, { channelId: CH2 }])

    expect(ok).toMatchObject({ channelId: CH, more: false })
    expect(refused).toEqual({ channelId: CH2, ...MESSAGE.ERRORS.NOT_MEMBER })
    expect(messageFindMany).toHaveBeenCalledTimes(1)
    expect(isChannelMember).toHaveBeenCalledWith({ channelId: CH2, userId: H, orgId: ORG })
  })

  it('sans curseur : les 50 derniers messages, du plus ancien au plus récent', async () => {
    // Prisma les rend du plus récent au plus ancien
    messageFindMany.mockResolvedValue([row(3), row(2), row(1)])

    const [result] = (await run([{ channelId: CH }])) as ChannelResult[]

    expect(result!.items.map((m) => m.id)).toEqual([mid(1), mid(2), mid(3)])
    expect(result!.more).toBe(false)
    expect(result!.next).toEqual({ updatedAt: at(-BRIDGE_OVERLAP) })
    expect(firstCall()).toMatchObject({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAGE_SIZE,
    })
    expect(firstCall().where).not.toHaveProperty('updatedAt')
  })

  it("avec curseur : lit par ordre d'arrivée dans une fenêtre de date bornée", async () => {
    const since = at(-60_000)
    await run([{ channelId: CH, cursor: { updatedAt: since.toISOString() } }])

    expect(firstCall()).toMatchObject({
      where: {
        updatedAt: { gte: since },
        createdAt: { gte: new Date(since.getTime() - MAX_BACKDATE_MS) },
      },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: BRIDGE_PAGE_SIZE + 1,
    })
  })

  it('curseur composite : départage les messages arrivés au même instant', async () => {
    const since = at(-60_000)
    await run([{ channelId: CH, cursor: { updatedAt: since.toISOString(), id: mid(9) } }])

    expect(firstCall().where.OR).toEqual([
      { updatedAt: { gt: since } },
      { updatedAt: since, id: { gt: mid(9) } },
    ])
    expect(firstCall().where).not.toHaveProperty('updatedAt')
  })

  it('page pleine : rend 100 messages, more et le curseur du dernier', async () => {
    const rows = Array.from({ length: BRIDGE_PAGE_SIZE + 1 }, (_, i) => row(i + 1))
    messageFindMany.mockResolvedValue(rows)

    const [result] = (await run([{ channelId: CH, cursor: { updatedAt: at(-60_000).toISOString() } }])) as ChannelResult[]

    expect(result!.items).toHaveLength(BRIDGE_PAGE_SIZE)
    expect(result!.more).toBe(true)
    expect(result!.next).toEqual({ updatedAt: rows[BRIDGE_PAGE_SIZE - 1]!.updatedAt, id: rows[BRIDGE_PAGE_SIZE - 1]!.id })
  })

  it('tout lu : more faux et curseur reculé du chevauchement', async () => {
    messageFindMany.mockResolvedValue([row(1), row(2)])

    const [result] = (await run([{ channelId: CH, cursor: { updatedAt: at(-60_000).toISOString() } }])) as ChannelResult[]

    expect(result!.more).toBe(false)
    expect(result!.next).toEqual({ updatedAt: at(-BRIDGE_OVERLAP) })
  })

  it("lit dans l'organisation de la session, sans messages supprimés ni sans auteur", async () => {
    await run([{ channelId: CH }])
    await run([{ channelId: CH, cursor: { updatedAt: at(-60_000).toISOString() } }])

    for (const [args] of messageFindMany.mock.calls) {
      expect(args.where).toMatchObject({
        channelId: CH,
        deletedAt: null,
        userId: { not: null },
        channel: { orgId: ORG },
      })
    }
  })

  it('la signature descend en base64, absente en null, sans aucun autre octet brut', async () => {
    const signature = new Uint8Array(64).fill(7)
    messageFindMany.mockResolvedValue([row(2, { signature: null }), row(1, { signature })])

    const [result] = (await run([{ channelId: CH }])) as ChannelResult[]

    expect(result!.items[0]!.signature).toBe(Buffer.from(signature).toString('base64'))
    expect(result!.items[0]!.signature).toHaveLength(88)
    expect(result!.items[1]!.signature).toBeNull()
    expect(Object.keys(firstCall().select).sort()).toEqual(
      ['channelId', 'content', 'createdAt', 'id', 'parentId', 'signature', 'updatedAt', 'user', 'userId'].sort(),
    )
  })

  it("une erreur de lecture sur un canal n'arrête pas les autres", async () => {
    messageFindMany.mockImplementation(async ({ where }: { where: { channelId: string } }) => {
      if (where.channelId === CH) throw new Error('base indisponible')
      return [row(1, { channelId: CH2 })]
    })

    const [failed, ok] = await run([{ channelId: CH }, { channelId: CH2 }])

    expect(failed).toMatchObject({ channelId: CH, code: ERROR_CODES.SERVER })
    expect(ok).toMatchObject({ channelId: CH2, more: false })
  })
})

describe('arrivée : updatedAt posé à l insertion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    isChannelMember.mockResolvedValue(true)
    messageCreateMany.mockResolvedValue({ count: 1 })
    messageFindUnique.mockResolvedValue(null)
    invalidateEvent.mockResolvedValue(undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  // Une date déclarée ancienne mais plausible (R3) : createdAt la garde, updatedAt est l'arrivée
  const declared = at(-3 * 86_400_000)

  it('createMessage', async () => {
    await createMessage({ orgId: ORG, userId: A, id: mid(1), channelId: CH, content: 'x', createdAt: declared, parentId: null })

    const [{ data }] = messageCreateMany.mock.calls[0]!
    expect(data[0]).toMatchObject({ createdAt: declared, updatedAt: NOW })
  })

  it('createRelayedMessage', async () => {
    const priv = ed.utils.randomSecretKey()
    getDeviceKeys.mockResolvedValue([Buffer.from(await ed.getPublicKeyAsync(priv)).toString('base64')])
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })

    const fields = {
      id: mid(2),
      channelId: CH,
      authorId: A,
      content: 'écrit hors ligne',
      parentId: null,
      createdAt: declared.toISOString(),
    }
    const signature = Buffer.from(await ed.signAsync(signingPayload({ v: 1, ...fields }), priv)).toString('base64')

    const res = await createRelayedMessagesAction([{ ...fields, signature }])

    expect(res).toMatchObject({ data: [{ id: mid(2), data: { created: true } }] })
    const [{ data }] = messageCreateMany.mock.calls[0]!
    expect(data[0]).toMatchObject({ createdAt: declared, updatedAt: NOW })
  })
})
```

## E. Mutations

```md
# Catalogue des tests par mutation (`apps/chat/src/lan`)

Ce document recense les mutations (casses volontaires) permettant de vérifier que chaque garde-fou de la découverte LAN (`discovery-controller.ts`) fait bien échouer un test précis.

> **Règle :** appliquer **une seule** mutation à la fois, lancer la commande associée (qui **doit échouer** avec un code de sortie non nul), puis annuler immédiatement la modification avant de passer à la suivante.

> Les sections 2 à 4 couvrent le pont LAN (descente, étape 4) : leurs fichiers sont hors de ce dossier, les chemins sont donnés en entier.

---

## 1. `discovery-controller.ts` (Étape 4 — Contrôleur de découverte UDP)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| L1 | `discovery-controller.ts` | Retirer la garde `if (generation === mine && wanted)` dans le callback de `deps.start` | `commencer, arrêter puis recommencer…` ou `end arrête l'écoute…` | `bun x vitest run apps/chat/src/lan/__tests__/discovery-controller.test.ts` |
| L2 | `discovery-controller.ts` | Remplacer `working = working.then(reconcile)` par `void reconcile()` dans `sync` | `commencer, arrêter puis recommencer…`, `arrêter pendant le démarrage…`, `recommencer après un arrêt complet…` | `bun x vitest run apps/chat/src/lan/__tests__/discovery-controller.test.ts` |

---

## 2. `packages/chat/src/bridge-down.ts` (Pont — descente : moteur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| B1 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, déplacer `cursors.set(channelId, next)` avant la boucle `for (const env of items)` | `un refus inconnu garde le curseur du canal et laisse les autres canaux avancer` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B2 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, remplacer `SKIPPED.has(reason)` par `true` | `un refus inconnu garde le curseur du canal et laisse les autres canaux avancer` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B3 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, retirer `parked.add(channelId)` du cas `outcome.error === 'not_member'` | `un canal refusé par le serveur (not_member) n'est plus demandé` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B4 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, retirer le bloc `if (reason === 'NotRunning')` | `relais fermé (NotRunning) : le pont s'arrête` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B5 | `packages/chat/src/bridge-down.ts` | Dans `read`, remplacer `chain < maxChain` par `true` | `page pleine : relit tout de suite, dans la limite de maxChain` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B6 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `failures += 1` | `échec de lecture : recul, puis reprise au rythme normal` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B7 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `if (!internet.enabled()) return null` | `Internet coupé : aucune lecture ; rétabli : lecture immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B8 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, retirer `if (mine !== generation) return 'stop'` situé juste après `await post(env)` | `stop pendant une lecture en vol : rien n'est inséré ensuite` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B9 | `packages/chat/src/bridge-down.ts` | Dans `start`, retirer `cursors.clear()` | `un nouveau start repart de l'historique initial` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |

---

## 3. `bridge-map.ts` (Pont — descente : traduction de la réponse serveur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| M1 | `bridge-map.ts` | Retirer `if (!row.userId) return null` dans `toEnvelope` | `ignore un message sans auteur`, `une page garde ses messages (sans ceux sans auteur), more et le curseur` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts` |
| M2 | `bridge-map.ts` | Remplacer `r.code === notMemberCode` par `false` dans `toOutcomes` | `traduit le refus d'appartenance et garde les autres erreurs` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts` |
| M3 | `bridge-map.ts` | Dans `toCursor`, toujours renvoyer `{ updatedAt: iso(next.updatedAt), id: next.id }` | `le curseur garde l'id seulement quand il y en a un` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts` |

---

## 4. `apps/web/src/services/message` (Pont — descente : serveur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| S1 | `database/message.bridge.ts` | Retirer `createdAt: { gte: bridgeCreatedAtFloor(cursor) }` du `where` incrémental | `avec curseur : lit par ordre d'arrivée dans une fenêtre de date bornée` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S2 | `database/message.bridge.ts` | Retirer `deletedAt: null` de `base` | `lit dans l'organisation de la session, sans messages supprimés ni sans auteur` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S3 | `database/message.bridge.ts` | Retirer `channel: { orgId }` de `base` | `lit dans l'organisation de la session, sans messages supprimés ni sans auteur` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S4 | `database/message.bridge.ts` | Remplacer `take: BRIDGE_PAGE_SIZE + 1` par `take: BRIDGE_PAGE_SIZE` | `page pleine : rend 100 messages, more et le curseur du dernier` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S5 | `database/message.relayed.ts` | Retirer `updatedAt: new Date()` du `createMany` | `arrivée : updatedAt posé à l insertion › createRelayedMessage` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S6 | `database/message.mutations.ts` | Retirer `updatedAt: new Date()` du `createMany` | `arrivée : updatedAt posé à l insertion › createMessage` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
```

## À faire de votre côté

1. **Régénérer le client RPC** : `bun --filter @attendancy/rpc gen`. Le stub `packages/rpc/src/generated/message.ts` gagnera `getBridgeMessagesAction`, et `apps/chat/src/lan/bridge.ts` ne compile qu'après cela.
2. **Résumé du service** : `apps/web/summary/` n'a pas de `message.json` (seulement `chat.json`). Le générateur est décrit dans `docs/cmd/generators.md`.
3. **Si vous m'autorisez à lancer les tests**, ou pour les lancer vous-même :
   - `cd packages/chat && bun x vitest run tests/bridge-down.test.ts`
   - `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts`
   - `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts`
   - et, côté serveur, les deux suites existantes (`message-signature`, `message-relayed`) : l'ajout de `updatedAt` ne devrait pas les casser (leurs assertions utilisent `objectContaining`).

**Ce que je n'ai pas pu vérifier :** les tests du moteur reposent sur des minuteries simulées avec une vidange de microtâches (`flush`, 25 tours). Si l'un d'eux est instable, c'est le premier réglage à toucher.

**Pour l'étape 5 :** les événements `cycle` portent déjà les compteurs (lus, insérés, connus, sautés). Il manque l'octet-volume, le bouton d'activation et la montée LAN → serveur (`createRelayedMessagesAction` n'est appelée par personne côté client).

## Candidats pour le registre `good-practices` (à valider)

1. **Règle** : lire de façon incrémentale par une colonne posée par le serveur à l'arrivée (`updatedAt`), jamais par une date déclarée par le client.
   **Preuve** : `apps/web/src/services/message/policy.ts:82-94` (R3, date déclarée jusqu'à 7 jours dans le passé).
   **Signal** : `orderBy: [{ updatedAt: 'asc' }`
2. **Règle** : une colonne dont dépend un curseur de synchronisation est posée explicitement à l'insertion, sans s'en remettre au défaut de l'ORM.
   **Preuve** : `apps/web/src/services/message/database/message.mutations.ts:78`.
   **Signal** : `updatedAt: new Date()` dans un `createMany`
3. **Règle** : un contrôleur à cycles asynchrones garde une génération incrémentée à chaque `start`/`stop`, pour ignorer les résultats d'un cycle arrêté.
   **Preuve** : `packages/chat/src/local-host-transport.ts:45-47` (`generation`).
   **Signal** : `if (mine !== generation)`