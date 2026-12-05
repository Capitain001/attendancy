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
