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
