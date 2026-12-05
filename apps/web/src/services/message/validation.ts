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
