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

// Retrouve le refus métier à partir du texte d'erreur conservé dans l'outbox (le code d'erreur,
// partagé entre plusieurs refus, ne les distingue pas). null = refus inconnu (erreur serveur, réseau...).
export function refusalFromError(error: string | undefined): MessageRefusal | null {
  if (!error) return null
  const found = (Object.keys(ERRORS) as MessageRefusal[]).find((key) => ERRORS[key].error === error)
  return found ?? null
}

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
