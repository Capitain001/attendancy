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
