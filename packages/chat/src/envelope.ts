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
