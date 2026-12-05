Le lot 2 est livré en un seul envoi : 12 fichiers complets, dont 3 nouveaux. Je n'ai lancé aucun test ni build.

Avant de lancer, régénère le client RPC : `bun --filter @attendancy/rpc gen` (fait aussi par `dev` et `build`). Il faut aussi relancer `message-signature.unit.test.ts`, car le fichier de test existant a dû être mis à jour (mock d'appartenance).

```ts
// src/services/message/validation.ts
import * as v from 'valibot'
import { validateWithId } from '@/utils/server/validation'
import type { CreateMessageData, UpdateMessageData } from './types'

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
// src/services/message/database/message.signature.ts
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'
import { getDeviceKeys } from '@/services/device/server'
import { MESSAGE, type MessageRefusal } from '../policy'

// Vérifie la signature d'un message contre les clés publiques de son auteur.
// L'enveloppe ne porte pas de deviceId : on essaie chaque clé non révoquée de l'utilisateur.
// Limite connue : un appareil révoqué n'est plus accepté, y compris pour un message signé
// avant sa révocation et synchronisé après.

// Clé ou signature mal formée = signature fausse, jamais une exception
async function verifies(signature: Uint8Array, payload: Uint8Array, publicKey: string) {
  try {
    return await ed.verifyAsync(signature, payload, new Uint8Array(Buffer.from(publicKey, 'base64')))
  } catch {
    return false
  }
}

export async function checkSignature(
  m: {
    id: string
    channelId: string
    // Auteur dont les clés vérifient la signature. Message normal : la session, jamais l'entrée.
    // Message relayé : l'auteur déclaré par le message, que SEULE sa signature prouve. Dans les
    // deux cas c'est lui qui est signé : un message signé au nom d'un autre échoue donc ici,
    // sans contrôle séparé.
    userId: string
    content: string
    parentId?: string | null
    // Date déclarée par le client, avant le plafonnement R3 (c'est elle qui a été signée)
    createdAt?: Date
    signature?: Uint8Array
  },
  // `required` : l'appelant exige la signature, quel que soit MESSAGE.SIGNATURE_REQUIRED.
  // Messages relayés : sans signature, rien ne prouve l'auteur.
  options: { required?: boolean } = {},
): Promise<MessageRefusal | null> {
  if (!m.signature) return options.required || MESSAGE.SIGNATURE_REQUIRED ? 'SIGNATURE_MISSING' : null
  // Le client signe toujours une date : sans elle, rien à vérifier
  if (!m.createdAt) return 'SIGNATURE_INVALID'

  const keys = await getDeviceKeys(m.userId)
  if (keys.length === 0) return 'SIGNATURE_KEY_UNKNOWN'

  // Mêmes octets que ceux signés par le client (packages/chat/src/signature.ts).
  // toISOString redonne la chaîne envoyée : le client envoie lui-même un toISOString().
  const payload = signingPayload({
    v: 1,
    id: m.id,
    channelId: m.channelId,
    authorId: m.userId,
    content: m.content,
    parentId: m.parentId ?? null,
    createdAt: m.createdAt.toISOString(),
  })

  for (const key of keys) {
    if (await verifies(m.signature, payload, key)) return null
  }
  return 'SIGNATURE_INVALID'
}
```

```ts
// apps/web/src/services/message/database/message.queries.ts
import { CACHE } from '@/cache/server/key'
import { Prisma } from '@/generated/prisma/browser'
import { prisma } from '@/lib/prisma'
import { cacheLife, cacheTag } from 'next/cache'
import { MESSAGES_PAGE_SIZE } from '../constants'
import { truncatePreview } from '../utils'

export const messageSelect = {
  id: true,
  content: true,
  createdAt: true,
  editedAt: true,
  updatedAt: true,
  channelId: true,
  parentId: true,
  user: { select: { id: true, firstName: true, lastName: true, avatar_url: true } },
  parent: {
    select: {
      id: true,
      content: true,
      deletedAt: true,
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  },
} as const satisfies Prisma.MessageSelect

export type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>

// Le contenu d'un parent supprimé ne sort jamais du serveur ; le reste est tronqué.
export function toMessageDto({ parent, ...message }: MessageRow) {
  return {
    ...message,
    parent: parent
      ? {
        id: parent.id,
        deleted: parent.deletedAt !== null,
        content: parent.deletedAt ? null : truncatePreview(parent.content),
        user: parent.user,
      }
      : null,
  }
}

// Curseur composite : createdAt seul sauterait les messages de même date.
export type MessageCursor = { createdAt: Date; id: string }

// Les plus RÉCENTS, rendus du plus ancien au plus récent.
export async function getMessages(channelId: string, orgId: string, limit = MESSAGES_PAGE_SIZE) {
  'use cache'
  cacheTag(CACHE.MESSAGE(orgId, channelId))
  cacheLife('seconds')
  const rows = await prisma.message.findMany({
    where: { channelId, deletedAt: null, channel: { orgId } },
    select: messageSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
  return rows.reverse().map(toMessageDto)
}

// Page de messages STRICTEMENT antérieurs au curseur, rendus du plus ancien au plus récent.
// Volontairement SANS "use cache" : chaque curseur crée une entrée qui sert rarement deux
// fois, et une page ancienne ne doit pas contenir un message tout juste supprimé.
// Index conseillé : @@index([channelId, createdAt(sort: Desc), id(sort: Desc)])
export async function getOlderMessages(
  channelId: string,
  orgId: string,
  before: MessageCursor,
  limit = MESSAGES_PAGE_SIZE,
) {
  const rows = await prisma.message.findMany({
    where: {
      channelId,
      deletedAt: null,
      channel: { orgId },
      OR: [
        { createdAt: { lt: before.createdAt } },
        { createdAt: before.createdAt, id: { lt: before.id } },
      ],
    },
    select: messageSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1, // +1 : détecte la page suivante sans count(*)
  })
  return { items: rows.slice(0, limit).reverse().map(toMessageDto), hasMore: rows.length > limit }
}

// Lectures de vérification avant écriture : volontairement SANS "use cache".
// Un cache périmé ferait rater un doublon ou valider un parent disparu.

// Exception assumée au scoping orgId : on cherche justement si un id est DÉJÀ
// pris, où que ce soit (la PK est globale). Le résultat n'est jamais exposé tel
// quel : policy R1/R2 le compare au canal et à l'auteur déjà validés.
// createdAt : la date d'origine, rendue à l'appelant quand l'id correspond à un rejeu (R2).
export const getMessageById = (messageId: string) =>
  prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, channelId: true, parentId: true, createdAt: true, user: { select: { id: true } } },
  })


// Lecture de vérification : volontairement sans "use cache" (l'état doit être frais).
// Un message supprimé n'est pas retrouvé : l'appelant le traite comme inexistant.
// Exposée aux autres services via server.ts (export * de database/).
export async function getMessageForNotification(messageId: string) {
  return prisma.message.findUnique({
    where: { id: messageId, deletedAt: null },
    select: {
      content: true,
      channelId: true,
      userId: true,
      parent: { select: { userId: true, deletedAt: true } },
    },
  })
}

export const findOwn = ({ id, userId, channelId }: { id: string; userId: string; channelId: string }) =>
  prisma.message.findFirst({ where: { id, userId, channelId }, select: { createdAt: true } })
```

```ts
// src/services/chat/database/message.mutations.ts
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

  const { count } = await tryConstraint(
    prisma.message.createMany({ data: [{ ...data, createdAt }], skipDuplicates: true }),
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
// src/services/message/database/message.relayed.ts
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

  // Ligne construite champ par champ : ni authorId ni uploaderId ne vont à Prisma
  const { count } = await tryConstraint(
    prisma.message.createMany({
      data: [{ id, channelId, userId: authorId, content, parentId, createdAt, signature: message.signature }],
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
export * from './message.queries'
export * from './message.mutations'
export * from './message.relayed'
```
(`apps/web/src/services/message/database/index.ts`, fichier complet ci-dessus)

```ts
export * from './message.queries'
export * from './message.mutations'
export * from './message.relayed'
```
(`apps/web/src/services/message/actions/index.ts`, fichier complet ci-dessus)

```ts
// src/services/message/actions/message.relayed.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS, ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import { relayedBatchSchema, relayedMessageSchema } from '../validation'
import type { RelayedBatchInput } from '../validation'
import { createRelayedMessage } from '../database'

// Résultat d'UN message du lot : succès ({ data }) ou refus ({ error, code }).
// `id` est null si l'entrée est trop mal formée pour en avoir un.
type RelayedResult =
  | { id: string; data: Awaited<ReturnType<typeof createRelayedMessage>> }
  | { id: string | null; error: string; code: string }

// Messages relayés par un pont. L'ENVOYEUR (user) et l'organisation viennent de la session ;
// l'AUTEUR de chaque message vient du message et n'est cru que si sa signature est valide
// (voir createRelayedMessage). createMessageAction, elle, ne change pas : son auteur reste la session.
//
// Un lot refusé en bloc (non authentifié, trop grand, pas un tableau) renvoie { error, code }.
// Sinon { data } : un résultat par message, dans l'ordre d'envoi. Un refus n'arrête pas le lot.
export async function createRelayedMessagesAction(input: RelayedBatchInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error, code: auth.code }
  const { user, orgId } = auth.data

  const batch = v.safeParse(relayedBatchSchema, input)
  if (!batch.success) {
    return { error: batch.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION }
  }

  // Dans l'ordre : un parent relayé dans le même lot est inséré avant sa réponse.
  const results: RelayedResult[] = []
  for (const raw of batch.output) {
    const parsed = v.safeParse(relayedMessageSchema, raw)
    if (!parsed.success) {
      const id =
        typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string' ? raw.id : null
      results.push({ id, error: parsed.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION })
      continue
    }
    try {
      results.push({
        id: parsed.output.id,
        data: await createRelayedMessage({ ...parsed.output, uploaderId: user.id, orgId }),
      })
    } catch (e) {
      results.push({ id: parsed.output.id, ...buildError(e) })
    }
  }
  return { data: results }
}
```

```ts
// src/lib/rpc/actions.ts
// apps/web/src/lib/rpc/actions.ts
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

```ts
// src/services/message/__tests__/message-signature.unit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import * as v from 'valibot'
import { signingPayload } from '@attendancy/chat'

const {
  getDeviceKeys,
  isChannelMember,
  messageCreateMany,
  messageFindFirst,
  messageFindUnique,
  invalidateEvent,
} = vi.hoisted(() => ({
  getDeviceKeys: vi.fn(),
  isChannelMember: vi.fn(),
  messageCreateMany: vi.fn(),
  messageFindFirst: vi.fn(),
  messageFindUnique: vi.fn(),
  invalidateEvent: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
vi.mock('@/services/channel-member/server', () => ({ isChannelMember }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    message: {
      createMany: messageCreateMany,
      findFirst: messageFindFirst,
      findUnique: messageFindUnique,
    },
  },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { checkSignature } from '../database/message.signature'
import { createMessage } from '../database/message.mutations'
import { createMessageSchema } from '../validation'
import { MESSAGE } from '../policy'
import { AppError } from '@/utils/server/error'

async function makeKeyPair() {
  const priv = ed.utils.randomSecretKey()
  const pub = await ed.getPublicKeyAsync(priv)
  return {
    priv,
    pubBase64: Buffer.from(pub).toString('base64'),
  }
}

async function signMsg(
  priv: Uint8Array,
  fields: {
    id: string
    channelId: string
    authorId: string
    content: string
    parentId?: string | null
    createdAt: Date
  },
) {
  const payload = signingPayload({
    v: 1,
    id: fields.id,
    channelId: fields.channelId,
    authorId: fields.authorId,
    content: fields.content,
    parentId: fields.parentId ?? null,
    createdAt: fields.createdAt.toISOString(),
  })
  return ed.signAsync(payload, priv)
}

// MESSAGE est figé au typage (as const) mais modifiable à l'exécution : les cas
// « signature obligatoire » basculent l'interrupteur, et afterEach le remet à false.
const setSignatureRequired = (value: boolean) => {
  ;(MESSAGE as { SIGNATURE_REQUIRED: boolean }).SIGNATURE_REQUIRED = value
}

describe('message signature verification', () => {
  const userId = '11111111-1111-4111-8111-111111111111'
  const otherUserId = '22222222-2222-4222-8222-222222222222'
  const channelId = '33333333-3333-4333-8333-333333333333'
  const messageId = '44444444-4444-4444-8444-444444444444'
  const orgId = '55555555-5555-4555-8555-555555555555'
  const parentId = '66666666-6666-4666-8666-666666666666'

  beforeEach(() => {
    vi.clearAllMocks()
    invalidateEvent.mockResolvedValue(undefined)
    // Par défaut la session est membre du canal : les cas ci-dessous testent la signature
    isChannelMember.mockResolvedValue(true)
  })

  afterEach(() => setSignatureRequired(false))

  describe('checkSignature', () => {
    it('accepte une signature valide de l auteur', async () => {
      const { priv, pubBase64 } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Bonjour le canal',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Bonjour le canal',
        createdAt,
        signature,
      })

      expect(refusal).toBeNull()
      expect(getDeviceKeys).toHaveBeenCalledWith(userId)
    })

    it('accepte si l une des clés non révoquées de l auteur correspond', async () => {
      const otherDevice = await makeKeyPair()
      const signingDevice = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(signingDevice.priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Multi-appareil',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([otherDevice.pubBase64, signingDevice.pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Multi-appareil',
        createdAt,
        signature,
      })

      expect(refusal).toBeNull()
    })

    it('refuse un mauvais auteur (signature valide pour un autre userId)', async () => {
      const { priv, pubBase64 } = await makeKeyPair()
      const createdAt = new Date()
      // Signé avec authorId = userId, mais vérifié côté serveur avec userId = otherUserId
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Usurpation',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId: otherUserId,
        content: 'Usurpation',
        createdAt,
        signature,
      })

      expect(refusal).toBe('SIGNATURE_INVALID')
    })

    it('refuse si la signature vient d une autre clé privée', async () => {
      const attacker = await makeKeyPair()
      const victim = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(attacker.priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Falsifié',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([victim.pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Falsifié',
        createdAt,
        signature,
      })

      expect(refusal).toBe('SIGNATURE_INVALID')
    })

    it('retourne SIGNATURE_KEY_UNKNOWN si l auteur n a aucune clé enregistrée', async () => {
      const { priv } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Sans clé en base',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Sans clé en base',
        createdAt,
        signature,
      })

      expect(refusal).toBe('SIGNATURE_KEY_UNKNOWN')
    })

    it('refuse une signature fournie sans date déclarée (createdAt absent)', async () => {
      const { priv } = await makeKeyPair()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Sans date',
        createdAt: new Date(),
      })

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Sans date',
        signature,
      })

      expect(refusal).toBe('SIGNATURE_INVALID')
      expect(getDeviceKeys).not.toHaveBeenCalled()
    })

    it('accepte un message non signé pendant la transition (SIGNATURE_REQUIRED = false)', async () => {
      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Message web non signé',
        createdAt: new Date(),
      })

      expect(refusal).toBeNull()
      expect(getDeviceKeys).not.toHaveBeenCalled()
    })

    describe('altération d un champ signé', () => {
      // Date fixe : l'altération de date vaut une milliseconde, sans dépendre de l'horloge
      const createdAt = new Date('2026-12-05T10:00:00.000Z')
      const original = {
        id: messageId,
        channelId,
        userId,
        content: 'Contenu d’origine',
        parentId: parentId as string | null,
        createdAt,
      }

      // Chaque champ couvert par la signature : le modifier après coup doit invalider
      const tampered: Array<[string, Partial<typeof original>]> = [
        ['le contenu', { content: 'Contenu altéré' }],
        ['le parent', { parentId: '77777777-7777-4777-8777-777777777777' }],
        ['le parent retiré', { parentId: null }],
        ['la date', { createdAt: new Date(createdAt.getTime() + 1) }],
        ['l id', { id: '88888888-8888-4888-8888-888888888888' }],
        ['le canal', { channelId: '99999999-9999-4999-8999-999999999999' }],
      ]

      it('accepte le message intact (témoin des cas suivants)', async () => {
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...original, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        expect(await checkSignature({ ...original, signature })).toBeNull()
      })

      it.each(tampered)('refuse quand %s est altéré', async (_field, change) => {
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...original, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        const refusal = await checkSignature({ ...original, ...change, signature })

        expect(refusal).toBe('SIGNATURE_INVALID')
      })

      it('traite un parent absent comme un parent null', async () => {
        const { priv, pubBase64 } = await makeKeyPair()
        const root = { ...original, parentId: null }
        const signature = await signMsg(priv, { ...root, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        const { parentId: _omitted, ...withoutParent } = root

        expect(await checkSignature({ ...withoutParent, signature })).toBeNull()
      })
    })

    describe('clé ou signature mal formée', () => {
      const createdAt = new Date('2026-12-05T10:00:00.000Z')
      const fields = { id: messageId, channelId, userId, content: 'Message', createdAt }

      it('refuse sans exception quand la clé enregistrée est mal formée', async () => {
        const { priv } = await makeKeyPair()
        const signature = await signMsg(priv, { ...fields, authorId: userId })
        // Pas du base64, vide, trop courte : aucune ne doit faire lever checkSignature
        getDeviceKeys.mockResolvedValue(['pas-une-clé!', '', Buffer.from([1, 2, 3]).toString('base64')])

        await expect(checkSignature({ ...fields, signature })).resolves.toBe('SIGNATURE_INVALID')
      })

      it('une clé mal formée ne masque pas la bonne clé qui la suit', async () => {
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...fields, authorId: userId })
        getDeviceKeys.mockResolvedValue(['pas-une-clé!', pubBase64])

        await expect(checkSignature({ ...fields, signature })).resolves.toBeNull()
      })

      it('refuse sans exception une signature de longueur inattendue', async () => {
        const { pubBase64 } = await makeKeyPair()
        getDeviceKeys.mockResolvedValue([pubBase64])

        await expect(
          checkSignature({ ...fields, signature: new Uint8Array(10) }),
        ).resolves.toBe('SIGNATURE_INVALID')
      })
    })

    describe('SIGNATURE_REQUIRED = true', () => {
      const createdAt = new Date('2026-12-05T10:00:00.000Z')
      const fields = { id: messageId, channelId, userId, content: 'Message', createdAt }

      it('refuse un message sans signature (SIGNATURE_MISSING)', async () => {
        setSignatureRequired(true)

        const refusal = await checkSignature(fields)

        expect(refusal).toBe('SIGNATURE_MISSING')
        expect(getDeviceKeys).not.toHaveBeenCalled()
      })

      it('accepte toujours un message correctement signé', async () => {
        setSignatureRequired(true)
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...fields, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        expect(await checkSignature({ ...fields, signature })).toBeNull()
      })

      it('createMessage refuse un nouveau message non signé, sans rien écrire', async () => {
        setSignatureRequired(true)
        messageFindFirst.mockResolvedValue(null)

        await expect(createMessage({ ...fields, orgId })).rejects.toMatchObject({
          constructor: AppError,
          message: MESSAGE.ERRORS.SIGNATURE_MISSING.error,
          code: MESSAGE.ERRORS.SIGNATURE_MISSING.code,
        })
        expect(messageCreateMany).not.toHaveBeenCalled()
      })

      it('createMessage laisse passer le rejeu d un message non signé déjà enregistré', async () => {
        setSignatureRequired(true)
        messageFindFirst.mockResolvedValue({ createdAt })

        const res = await createMessage({ ...fields, orgId })

        expect(res).toEqual({ id: messageId, created: false, createdAt })
        expect(messageCreateMany).not.toHaveBeenCalled()
      })
    })

    describe('option required (messages relayés)', () => {
      it('impose la signature même quand SIGNATURE_REQUIRED est à false', async () => {
        const fields = { id: messageId, channelId, userId, content: 'Message', createdAt: new Date() }

        expect(MESSAGE.SIGNATURE_REQUIRED).toBe(false)
        await expect(checkSignature(fields)).resolves.toBeNull()
        await expect(checkSignature(fields, { required: true })).resolves.toBe('SIGNATURE_MISSING')
        expect(getDeviceKeys).not.toHaveBeenCalled()
      })
    })
  })

  describe('createMessage — appartenance au canal', () => {
    const fields = { id: messageId, channelId, userId, content: 'Message', createdAt: new Date() }

    it('vérifie l appartenance de la session dans l organisation de la session', async () => {
      messageCreateMany.mockResolvedValue({ count: 1 })

      await createMessage({ ...fields, orgId })

      expect(isChannelMember).toHaveBeenCalledWith({ channelId, userId, orgId })
    })

    it('refuse un non-membre (NOT_MEMBER), sans rien écrire', async () => {
      isChannelMember.mockResolvedValue(false)
      messageFindFirst.mockResolvedValue(null)

      await expect(createMessage({ ...fields, orgId })).rejects.toMatchObject({
        constructor: AppError,
        message: MESSAGE.ERRORS.NOT_MEMBER.error,
        code: MESSAGE.ERRORS.NOT_MEMBER.code,
      })
      expect(getDeviceKeys).not.toHaveBeenCalled()
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('laisse passer le rejeu d un message déjà enregistré même si l auteur a quitté le canal', async () => {
      isChannelMember.mockResolvedValue(false)
      messageFindFirst.mockResolvedValue({ createdAt: fields.createdAt })

      const res = await createMessage({ ...fields, orgId })

      expect(res).toEqual({ id: messageId, created: false, createdAt: fields.createdAt })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })
  })

  describe('createMessage — rejeu après révocation', () => {
    it('laisse passer un rejeu déjà enregistré même si l appareil a été révoqué depuis', async () => {
      const { priv } = await makeKeyPair()
      const originalCreatedAt = new Date(Date.now() - 60_000)
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Message déjà synchronisé',
        createdAt: originalCreatedAt,
      })
      // Appareil révoqué -> plus aucune clé active en base
      getDeviceKeys.mockResolvedValue([])
      // Mais le message existe déjà en base pour cet auteur/canal
      messageFindFirst.mockResolvedValue({ createdAt: originalCreatedAt })

      const res = await createMessage({
        id: messageId,
        channelId,
        userId,
        orgId,
        content: 'Message déjà synchronisé',
        createdAt: originalCreatedAt,
        signature,
      })

      expect(res).toEqual({
        id: messageId,
        created: false,
        createdAt: originalCreatedAt,
      })
      expect(messageCreateMany).not.toHaveBeenCalled()
      expect(invalidateEvent).not.toHaveBeenCalled()
    })

    it('refuse un nouveau message si l appareil a été révoqué (aucune clé active)', async () => {
      const { priv } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Nouveau message après révocation',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([])
      messageFindFirst.mockResolvedValue(null)

      await expect(
        createMessage({
          id: messageId,
          channelId,
          userId,
          orgId,
          content: 'Nouveau message après révocation',
          createdAt,
          signature,
        }),
      ).rejects.toMatchObject({
        constructor: AppError,
        message: MESSAGE.ERRORS.SIGNATURE_KEY_UNKNOWN.error,
        code: MESSAGE.ERRORS.SIGNATURE_KEY_UNKNOWN.code,
      })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('stocke la signature vérifiée pour un nouveau message valide', async () => {
      const { priv, pubBase64 } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Message signé',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([pubBase64])
      messageCreateMany.mockResolvedValue({ count: 1 })

      const res = await createMessage({
        id: messageId,
        channelId,
        userId,
        orgId,
        content: 'Message signé',
        createdAt,
        signature,
      })

      expect(res).toEqual({
        id: messageId,
        created: true,
        createdAt,
      })
      expect(messageCreateMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ id: messageId, signature })],
        skipDuplicates: true,
      })
      expect(invalidateEvent).toHaveBeenCalledWith('MESSAGE_CREATED', orgId, channelId)
    })
  })

  describe('createMessageSchema', () => {
    it('décode une signature Ed25519 base64 (88 car.) en Uint8Array de 64 octets', () => {
      const rawSig = new Uint8Array(64).fill(7)
      const sigBase64 = Buffer.from(rawSig).toString('base64')
      expect(sigBase64).toHaveLength(88)

      const parsed = v.safeParse(createMessageSchema, {
        id: messageId,
        channelId,
        content: 'Salut',
        createdAt: new Date().toISOString(),
        signature: sigBase64,
      })

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.output.signature).toBeInstanceOf(Uint8Array)
        expect(parsed.output.signature).toHaveLength(64)
        expect(Array.from(parsed.output.signature!)).toEqual(Array.from(rawSig))
      }
    })

    it('rejette une signature de longueur invalide ou non base64', () => {
      const tooShort = v.safeParse(createMessageSchema, {
        id: messageId,
        channelId,
        content: 'Salut',
        signature: 'abc',
      })
      expect(tooShort.success).toBe(false)

      const badChars = v.safeParse(createMessageSchema, {
        id: messageId,
        channelId,
        content: 'Salut',
        signature: '!'.repeat(88),
      })
      expect(badChars.success).toBe(false)
    })
  })
})
```

```ts
// src/services/message/__tests__/message-relayed.unit.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'

const {
  authAccess,
  getDeviceKeys,
  isChannelMember,
  messageCreateMany,
  messageFindUnique,
  invalidateEvent,
} = vi.hoisted(() => ({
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
  prisma: {
    message: {
      createMany: messageCreateMany,
      findUnique: messageFindUnique,
    },
  },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { createRelayedMessagesAction } from '../actions/message.relayed'
import { checkSignature } from '../database/message.signature'
import { MAX_RELAYED_BATCH } from '../validation'
import { MESSAGE } from '../policy'
import { ERROR_CODES } from '@/config'

// Ids : A est l'auteur, H l'hôte du pont (l'envoyeur, celui de la session), B un tiers
const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const B = '33333333-3333-4333-8333-333333333333'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'
const mid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`

// Base simulée : une ligne porte tout ce que lisent le contrôle du parent et la détection de rejeu
type Row = {
  id: string
  channelId: string
  parentId: string | null
  deletedAt: Date | null
  createdAt: Date
  user: { id: string } | null
}
const rows = new Map<string, Row>()
const members = new Set<string>()
const keys = new Map<string, string[]>()
const memberKey = (channelId: string, userId: string) => `${channelId}:${userId}`

async function makeKeyPair() {
  const priv = ed.utils.randomSecretKey()
  const pub = await ed.getPublicKeyAsync(priv)
  return { priv, pubBase64: Buffer.from(pub).toString('base64') }
}

let author: Awaited<ReturnType<typeof makeKeyPair>>
let host: Awaited<ReturnType<typeof makeKeyPair>>

// Message tel que le pont l'envoie : la signature est celle de l'AUTEUR (ou d'un autre signeur
// quand le cas teste une usurpation).
async function message(
  o: {
    id?: string
    channelId?: string
    parentId?: string | null
    content?: string
    createdAt?: string
    signer?: Uint8Array
  } = {},
) {
  const fields = {
    id: o.id ?? mid(1),
    channelId: o.channelId ?? CH,
    authorId: A,
    content: o.content ?? 'Bonjour depuis le LAN',
    parentId: o.parentId ?? null,
    createdAt: o.createdAt ?? new Date(Date.now() - 60_000).toISOString(),
  }
  const payload = signingPayload({ v: 1, ...fields })
  const signature = Buffer.from(await ed.signAsync(payload, o.signer ?? author.priv)).toString('base64')
  return { ...fields, signature }
}

// Résultats message par message d'un lot accepté
async function run(batch: unknown[]) {
  const res = await createRelayedMessagesAction(batch)
  if (!('data' in res)) throw new Error(`lot refusé en bloc : ${res.error}`)
  return res.data
}

const refused = (id: string, refusal: keyof typeof MESSAGE.ERRORS) => ({
  id,
  error: MESSAGE.ERRORS[refusal].error,
  code: MESSAGE.ERRORS[refusal].code,
})

const createdOk = (id: string) => ({ id, data: expect.objectContaining({ id, created: true }) })

describe('createRelayedMessagesAction', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    rows.clear()
    members.clear()
    keys.clear()
    author = await makeKeyPair()
    host = await makeKeyPair()
    keys.set(A, [author.pubBase64])
    keys.set(H, [host.pubBase64])
    members.add(memberKey(CH, A))
    members.add(memberKey(CH, H))

    // La session est celle de l'hôte (l'envoyeur), jamais celle de l'auteur
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
    getDeviceKeys.mockImplementation(async (userId: string) => keys.get(userId) ?? [])
    isChannelMember.mockImplementation(
      async ({ channelId, userId }: { channelId: string; userId: string }) =>
        members.has(memberKey(channelId, userId)),
    )
    messageFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null)
    // Modélise skipDuplicates : un id déjà pris n'insère rien
    messageCreateMany.mockImplementation(async ({ data }: { data: Array<Record<string, unknown>> }) => {
      const [row] = data as Array<{ id: string; channelId: string; parentId: string | null; createdAt: Date; userId: string }>
      if (rows.has(row!.id)) return { count: 0 }
      rows.set(row!.id, {
        id: row!.id,
        channelId: row!.channelId,
        parentId: row!.parentId ?? null,
        deletedAt: null,
        createdAt: row!.createdAt,
        user: { id: row!.userId },
      })
      return { count: 1 }
    })
    invalidateEvent.mockResolvedValue(undefined)
  })

  describe('auteur et envoyeur', () => {
    it('enregistre sous l auteur le message relayé par l hôte', async () => {
      const msg = await message()

      const [result] = await run([msg])

      expect(result).toEqual({ id: msg.id, data: { id: msg.id, created: true, createdAt: expect.any(Date) } })
      expect(messageCreateMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ id: msg.id, userId: A, channelId: CH, content: msg.content })],
        skipDuplicates: true,
      })
      expect(invalidateEvent).toHaveBeenCalledWith('MESSAGE_CREATED', ORG, CH)
    })

    it('ne transmet jamais authorId ni uploaderId à Prisma', async () => {
      await run([await message()])

      const row = messageCreateMany.mock.calls[0]![0].data[0]
      expect(Object.keys(row).sort()).toEqual([
        'channelId',
        'content',
        'createdAt',
        'id',
        'parentId',
        'signature',
        'userId',
      ])
    })

    it('refuse une signature faite par l hôte au nom de l auteur', async () => {
      const msg = await message({ signer: host.priv })

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'SIGNATURE_INVALID'))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('refuse un auteur non membre du canal', async () => {
      members.delete(memberKey(CH, A))
      const msg = await message()

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'NOT_MEMBER'))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('refuse un envoyeur non membre du canal', async () => {
      members.delete(memberKey(CH, H))
      const msg = await message()

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'NOT_MEMBER'))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('vérifie l appartenance dans l organisation de la session de l envoyeur', async () => {
      await run([await message()])

      expect(isChannelMember).toHaveBeenCalledWith({ channelId: CH, userId: A, orgId: ORG })
      expect(isChannelMember).toHaveBeenCalledWith({ channelId: CH, userId: H, orgId: ORG })
    })
  })

  describe('signature obligatoire', () => {
    it('refuse un message sans signature, même avec SIGNATURE_REQUIRED à false', async () => {
      expect(MESSAGE.SIGNATURE_REQUIRED).toBe(false)
      const { signature: _signature, ...unsigned } = await message()

      const [result] = await run([unsigned])

      expect(result).toEqual(expect.objectContaining({ id: unsigned.id, code: ERROR_CODES.VALIDATION }))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('checkSignature exige la signature quand required est demandé, interrupteur à false', async () => {
      const fields = { id: mid(1), channelId: CH, userId: A, content: 'Message', createdAt: new Date() }

      expect(MESSAGE.SIGNATURE_REQUIRED).toBe(false)
      await expect(checkSignature(fields, { required: true })).resolves.toBe('SIGNATURE_MISSING')
    })
  })

  describe('insertion idempotente par id', () => {
    it('un rejeu identique réussit avec created: false et la date d origine', async () => {
      const msg = await message()
      const [first] = await run([msg])
      const original = (first as { data: { createdAt: Date } }).data.createdAt

      const [second] = await run([msg])

      expect(second).toEqual({ id: msg.id, data: { id: msg.id, created: false, createdAt: original } })
      expect(invalidateEvent).toHaveBeenCalledTimes(1)
    })

    // Un id déjà pris par un autre auteur, canal ou parent n'est pas un rejeu : c'est un conflit
    const conflicts: Array<[string, Partial<Row>]> = [
      ['un autre auteur', { user: { id: B } }],
      ['un autre canal', { channelId: CH2 }],
      ['un autre parent', { parentId: mid(9) }],
    ]

    it.each(conflicts)('refuse en conflit un id déjà pris par %s', async (_label, existing) => {
      const msg = await message()
      rows.set(msg.id, {
        id: msg.id,
        channelId: CH,
        parentId: null,
        deletedAt: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        user: { id: A },
        ...existing,
      })

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'ID_TAKEN'))
      expect(invalidateEvent).not.toHaveBeenCalled()
    })

    it('accepte le rejeu d un message déjà enregistré même si l appareil de l auteur a été révoqué', async () => {
      const msg = await message()
      const [first] = await run([msg])
      const original = (first as { data: { createdAt: Date } }).data.createdAt
      keys.set(A, [])

      const [second] = await run([msg])

      expect(second).toEqual({ id: msg.id, data: { id: msg.id, created: false, createdAt: original } })
      expect(messageCreateMany).toHaveBeenCalledTimes(1)
    })

    it('accepte le rejeu d un message déjà enregistré même si l auteur a quitté le canal', async () => {
      const msg = await message()
      const [first] = await run([msg])
      const original = (first as { data: { createdAt: Date } }).data.createdAt
      members.delete(memberKey(CH, A))

      const [second] = await run([msg])

      expect(second).toEqual({ id: msg.id, data: { id: msg.id, created: false, createdAt: original } })
      expect(messageCreateMany).toHaveBeenCalledTimes(1)
    })
  })

  describe('R3 : date déclarée', () => {
    it('accepte un message de plus de 7 jours (signé sur sa date déclarée) mais le date de sa synchronisation', async () => {
      const old = new Date(Date.now() - 10 * 86_400_000).toISOString()
      const msg = await message({ createdAt: old })

      const [result] = await run([msg])

      expect(result).toEqual(createdOk(msg.id))
      const stored = messageCreateMany.mock.calls[0]![0].data[0].createdAt as Date
      expect(Date.now() - stored.getTime()).toBeLessThan(5_000)
    })
  })

  describe('lot', () => {
    it('un refus n arrête pas le lot : chaque message a son résultat', async () => {
      const bad = await message({ id: mid(1), signer: host.priv })
      const good = await message({ id: mid(2) })

      const results = await run([bad, good])

      expect(results).toEqual([refused(mid(1), 'SIGNATURE_INVALID'), createdOk(mid(2))])
    })

    it('un message mal formé a son propre résultat, avec son id quand il en a un', async () => {
      const good = await message({ id: mid(2) })

      const results = await run([{ id: mid(1), content: 'incomplet' }, 42, good])

      expect(results[0]).toEqual(expect.objectContaining({ id: mid(1), code: ERROR_CODES.VALIDATION }))
      expect(results[1]).toEqual(expect.objectContaining({ id: null, code: ERROR_CODES.VALIDATION }))
      expect(results[2]).toEqual(createdOk(mid(2)))
    })

    it('traite le lot dans l ordre : le parent relayé dans le même lot précède sa réponse', async () => {
      const parent = await message({ id: mid(1) })
      const reply = await message({ id: mid(2), parentId: mid(1) })

      const results = await run([parent, reply])

      expect(results).toEqual([createdOk(mid(1)), createdOk(mid(2))])
    })

    it('une réponse placée avant son parent revient en PARENT_MISSING (rejouable)', async () => {
      const parent = await message({ id: mid(1) })
      const reply = await message({ id: mid(2), parentId: mid(1) })

      const results = await run([reply, parent])

      expect(results).toEqual([refused(mid(2), 'PARENT_MISSING'), createdOk(mid(1))])
      expect(MESSAGE.RETRYABLE_CODES).toContain(MESSAGE.ERRORS.PARENT_MISSING.code)
    })

    it('refuse en bloc un lot de plus de MAX_RELAYED_BATCH messages', async () => {
      const res = await createRelayedMessagesAction(Array.from({ length: MAX_RELAYED_BATCH + 1 }, () => ({})))

      expect(res).toEqual({ error: expect.any(String), code: ERROR_CODES.VALIDATION })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('refuse en bloc une entrée qui n est pas un tableau', async () => {
      const res = await createRelayedMessagesAction({} as never)

      expect(res).toEqual({ error: expect.any(String), code: ERROR_CODES.VALIDATION })
    })

    it('ne traite rien sans session valide', async () => {
      authAccess.mockResolvedValueOnce({ error: 'Non authentifié', code: ERROR_CODES.UNAUTHORIZED })

      const res = await createRelayedMessagesAction([await message()])

      expect(res).toEqual({ error: 'Non authentifié', code: ERROR_CODES.UNAUTHORIZED })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })
  })
})
```

Points à connaître :

- **Fichiers touchés** : `validation.ts`, `message.signature.ts`, `message.queries.ts` (`createdAt` ajouté au `select` de `getMessageById`), `message.mutations.ts`, les deux `index.ts`, `lib/rpc/actions.ts`, `message-signature.unit.test.ts`. **Nouveaux** : `database/message.relayed.ts`, `actions/message.relayed.ts`, `__tests__/message-relayed.unit.test.ts`.
- **`policy.ts` et `actions/message.mutations.ts`** : inchangés. `NOT_MEMBER` et `ID_TAKEN` existaient déjà.
- **Validation** : j'ai factorisé le contenu, la date et la signature en champs partagés, pour que les deux schémas aient exactement les mêmes bornes. Le comportement de `createMessageSchema` ne change pas. J'ai aussi corrigé le chemin en en-tête du fichier (`chat` devenu `message`).
- **Optimisation** : si l'envoyeur est l'auteur (un pont qui relaie ses propres messages), le contrôle d'appartenance n'est fait qu'une fois.
- **Les tests vérifient** :
  - l'auteur et l'envoyeur membres, l'appartenance dans l'organisation de la session de l'envoyeur ;
  - le rejeu après révocation et après départ du canal ;
  - les trois conflits d'id ;
  - la date de plus de 7 jours ;
  - le lot mixte et l'ordre parent puis réponse.

Dis-moi ce qui casse à l'exécution. Ensuite vient l'étape 2 (relais Rust), pour laquelle je te propose d'abord un plan.