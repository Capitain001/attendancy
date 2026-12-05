Étape 3 codée. Pour trois fichiers (`validation.ts`, `policy.ts`, `device.queries.ts`) et `message.mutations.ts`, je n'ai vu que des extraits : je donne donc le bloc ou la fonction complète à remplacer, avec les imports à ajouter, plutôt que le fichier entier.

**Écarts avec le plan**
- Le payload est reconstruit avec `data.createdAt.toISOString()` (la `Date` déjà parsée) et non la chaîne brute. C'est identique pour le client, qui envoie toujours un `toISOString()`, et ça évite de transporter la chaîne brute à travers l'action.
- Le rejeu est géré par un `refuse()` commun : un message déjà enregistré réussit toujours, même si l'appareil a été révoqué depuis.
- `SIGNATURE_KEY_UNKNOWN` réutilise le code `NOT_FOUND`, donc `RETRYABLE_CODES` reste inchangé. Effet de bord : tout `NOT_FOUND` est déjà retryable.
- Le point 7 (enregistrement de l'appareil hors de `login()`) n'est pas codé, car tu as validé 1 à 6. Conséquence : un utilisateur sans clé en base reste `pending` (retryable) tant qu'il n'a pas rejoué un `login()`. Dis-moi si je le fais.

**Dépendance :** ajouter `"@noble/ed25519": "^3.2.0"` dans `apps/web/package.json` (même version que `packages/auth`).

```prisma
// apps/web/prisma/schemas/communication.prisma (modèle Message, seul le commentaire de `signature` change : pas de migration)
// Soft delete : un message supprimé s'affiche "supprimé" sans trouer les
// fils de réponses (parentId).
model Message {
  id        String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  content   String
  createdAt DateTime  @default(now())
  userId    String?   @db.Uuid
  editedAt  DateTime?
  deletedAt DateTime?
  channelId String    @db.Uuid
  parentId  String?   @db.Uuid
  signature Bytes? // Signature Ed25519 de l'auteur (64 octets) ; null = message non signé
  updatedAt DateTime  @updatedAt
  channel   Channel   @relation(fields: [channelId], references: [id], onDelete: Cascade)
  parent    Message?  @relation("MessageReplies", fields: [parentId], references: [id])
  replies   Message[] @relation("MessageReplies")
  user      User?     @relation(fields: [userId], references: [id], onDelete: SetNull)

  @@index([channelId, createdAt])
  @@index([userId])
  @@index([parentId])
  @@schema("public")
}
```

```ts
// apps/web/src/services/message/types.ts
// src/services/message/types.ts
// generated.types.ts : auto-généré (npx tsx scripts/generate/types/types.ts message)
export * from './generated.types'

import type { Prisma } from '@/generated/prisma/client'

// `signature` : signature Ed25519 de l'auteur, vérifiée avant l'écriture (voir database/message.signature.ts)
export type CreateMessageData = Pick<Prisma.MessageUncheckedCreateInput, 'id' | 'content' | 'channelId' | 'parentId' | 'createdAt' | 'signature'>


export type UpdateMessageData = Pick<Prisma.MessageUncheckedUpdateInput, 'content'>
```

```ts
// apps/web/src/services/message/validation.ts (remplace le bloc des lignes 19-43 ; au passage, le commentaire de la ligne 18 doit dire : « signature : signature de l'auteur, vérifiée côté serveur »)
export const createMessageSchema = v.object({
  id: v.pipe(v.string(), v.uuid('ID de message invalide')),
  createdAt: v.optional(
    v.pipe(
      v.string(),
      v.isoTimestamp('Date invalide'),
      v.transform((s) => new Date(s)),
      // Garde-fou : une chaîne bien formée peut quand même donner une date invalide.
      v.check((d) => !Number.isNaN(d.getTime()), 'Date invalide'),
    ),
  ),
  // 4000 caractères max : borne la taille des messages stockés et relayés.
  content: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, 'Le message ne peut pas être vide'),
    v.maxLength(4000, 'Message trop long'),
  ),
  channelId: v.pipe(v.string(), v.uuid('ID de canal invalide')),
  // Réponse dans un fil : null ou absent = message racine.
  parentId: v.optional(v.nullable(v.pipe(v.string(), v.uuid('ID parent invalide')))),
  // Signature Ed25519 de l'auteur : 64 octets, soit 88 caractères en base64 avec remplissage.
  // Décodée ici ; la vérification se fait dans createMessage, une fois le rejeu écarté.
  signature: v.optional(
    v.pipe(
      v.string(),
      v.length(88, 'Signature invalide'),
      v.base64('Signature invalide'),
      v.transform((s) => new Uint8Array(Buffer.from(s, 'base64'))),
    ),
  ),
} satisfies Record<keyof CreateMessageData, unknown>)

export type CreateMessageInput = v.InferInput<typeof createMessageSchema>
export type CreateMessageOutput = v.InferOutput<typeof createMessageSchema>
```

```ts
// apps/web/src/services/message/policy.ts (remplace le bloc des lignes 13-50 ; le reste du fichier, dont checkParent, ne change pas)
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
```

```ts
// apps/web/src/services/device/database/device.queries.ts (à AJOUTER à la suite des fonctions existantes, sans toucher au reste ; la fonction ne porte pas de "use cache" et n'utilise donc ni cacheTag ni cacheLife)
// Clés publiques des appareils non révoqués d'un utilisateur, pour vérifier la signature de ses messages.
// Sans "use cache" : un appareil révoqué ne doit plus pouvoir signer pendant la durée d'un cache.
export async function getDeviceKeys(userId: string) {
  const devices = await prisma.userDevice.findMany({
    where: { userId, revokedAt: null, publicKey: { not: null } },
    select: { publicKey: true },
  })
  return devices.flatMap((d) => (d.publicKey ? [d.publicKey] : []))
}
```

```ts
// apps/web/src/services/message/database/message.signature.ts
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'
import { getDeviceKeys } from '@/services/device/database/device.queries'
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

export async function checkSignature(m: {
  id: string
  channelId: string
  // Auteur : vient de la session, jamais de l'entrée. C'est lui qui est signé : un message
  // signé au nom d'un autre échoue donc ici, sans contrôle séparé.
  userId: string
  content: string
  parentId?: string | null
  // Date déclarée par le client, avant le plafonnement R3 (c'est elle qui a été signée)
  createdAt?: Date
  signature?: Uint8Array
}): Promise<MessageRefusal | null> {
  if (!m.signature) return MESSAGE.SIGNATURE_REQUIRED ? 'SIGNATURE_MISSING' : null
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
// apps/web/src/services/message/database/message.mutations.ts (remplace createMessage, lignes 11-68, commentaire compris ; ajouter aux imports : `import { checkSignature } from './message.signature'` et `type MessageRefusal` à l'import existant de '../policy')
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
// Signature : vérifiée avant l'insertion (parent d'abord, puis signature). Un message déjà
// enregistré n'est jamais refusé pour cela : un rejeu passe même si l'appareil a été révoqué
// entre-temps. Une signature valide est stockée avec le message ; absente, elle reste null.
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
```

```tsx
//apps\web\src\modules\chat\ChatSyncProvider.tsx
'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { onlineManager, useQueryClient } from '@tanstack/react-query'
import {
  createChatSync,
  createInbox,
  createLanTransport,
  createOutbox,
  decodePairing,
  encodePairing,
  type ChatSync,
  type Envelope,
  type Inbox,
  type InboxRecord,
  type Outbox,
  type OutboxItem,
  type Pairing,
  type SendResult,
  type Signer,
  type TransportStatus,
  type WebSocketCtor,
} from '@attendancy/chat'
import { idbStore } from '@attendancy/chat/idb'
import { createMessageAction } from '@/services/message/actions'
import { MESSAGE } from '@/services/message/policy'
import { ERROR_CODES } from '@/config/constants'
import { notifyChannelMembersAction } from '@/services/notification'
import { messageEntityPatch, mapMessageUser } from '@/hooks/data/messages/utils'
import type { PresenceUser } from '@attendancy/user'
import { insertMessage } from './cache'
import { broadcastSent } from './realtime-registry'

const LAN_KEY = 'attendancy-chat-lan'
export type LanState = {
  status: TransportStatus
  failure: string | null
  pairing: Pairing | null
  omitted: number // messages plus anciens non reçus au dernier welcome (0 = historique complet)
}
const LAN_IDLE: LanState = { status: 'idle', failure: null, pairing: null, omitted: 0 }

type SavedLan = { link: string; channels?: string[] }
const MAX_SAVED_CHANNELS = 64

function saveLan(p: Pairing, channels: string[] | null) {
  try {
    const value: SavedLan = { link: encodePairing(p), ...(channels ? { channels } : {}) }
    sessionStorage.setItem(LAN_KEY, JSON.stringify(value))
  } catch {
    /* indisponible */
  }
}

function loadLan(): { pairing: Pairing; channels: string[] | null } | null {
  try {
    const raw = sessionStorage.getItem(LAN_KEY)
    if (!raw) return null
    let link = raw // ancien format : le lien seul
    let channels: string[] | null = null
    if (raw.startsWith('{')) {
      const saved = JSON.parse(raw) as Partial<SavedLan>
      link = String(saved.link ?? '')
      if (Array.isArray(saved.channels)) {
        channels = saved.channels.filter((c): c is string => typeof c === 'string').slice(0, MAX_SAVED_CHANNELS)
      }
    }
    const pairing = decodePairing(link) // revalide format et hôte local
    return pairing ? { pairing, channels: channels?.length ? channels : null } : null
  } catch {
    return null
  }
}

type Ctx = {
  engine: ChatSync
  outbox: Outbox
  inbox: Inbox
  version: number // incrémenté à chaque changement d'outbox ou d'inbox
  lan: LanState
  confirm: (ids: string[]) => Promise<void>
  connectLan: (p: Pairing, opts?: { channels?: string[] }) => void
  disconnectLan: () => void
}

const ChatSyncContext = createContext<Ctx | null>(null)
export const useChatSync = () => useContext(ChatSyncContext)

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms)
    ),
  ])

// Codes d'erreur transitoires : le message reste pending et sera rejoué automatiquement
const RETRYABLE_CODES = new Set<string>([
  ERROR_CODES.UNAUTHORIZED, // token expiré après une session hors-ligne prolongée
  ERROR_CODES.SERVER, // panne réseau/serveur temporaire
  ...(MESSAGE.RETRYABLE_CODES as readonly string[]), // ex: PARENT_MISSING, SIGNATURE_KEY_UNKNOWN
])

export function ChatSyncProvider({
  user,
  channelIds,
  webSocketImpl,
  sign,
  children,
}: {
  user: PresenceUser
  channelIds: string[]
  // Client WebSocket du LAN. Absent = celui du navigateur. L'app Tauri passe l'adaptateur du
  // plugin : le WebSocket du navigateur n'est pas fiable pour ws:// vers un appareil local.
  webSocketImpl?: WebSocketCtor
  // Signeur des messages de l'utilisateur (clé de l'appareil, fournie par l'app qui la détient).
  // Absent = messages non signés (sig null), comportement actuel.
  sign?: Signer
  children: ReactNode
}) {
  const queryClient = useQueryClient()
  const [version, setVersion] = useState(0)
  const [lan, setLan] = useState<LanState>(LAN_IDLE)
  const [ctx, setCtx] = useState<Omit<Ctx, 'version' | 'lan'> | null>(null)
  const userRef = useRef(user)
  const channelsRef = useRef(channelIds)
  const webSocketRef = useRef(webSocketImpl)
  const signRef = useRef(sign)
  const resumeRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    userRef.current = user
    channelsRef.current = channelIds
    webSocketRef.current = webSocketImpl
    signRef.current = sign
  })

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    // Inbox propre à chaque compte : les messages de pairs ne se retrouvent pas chez le suivant
    const inbox = createInbox({
      store: idbStore<InboxRecord>(
        `attendancy-chat-inbox:${user.id}`
      ),
    })
    const outbox = createOutbox({
      store: idbStore<OutboxItem>('attendancy-chat-outbox'),
      userId: user.id,
      crossTab: true,
    })

    const sendToServer = async (item: OutboxItem): Promise<SendResult> => {
      const vars = {
        id: item.id,
        channelId: item.channelId,
        content: item.content,
        parentId: item.parentId,
        createdAt: item.createdAt,
      }
      // Exception (réseau KO, délai dépassé) = reste pending. Un renvoi est idempotent côté serveur.
      // La signature part avec l'action mais pas dans `vars` : vars alimente aussi le cache local,
      // où elle n'a rien à faire. Absente (message non signé) : undefined, le serveur l'accepte.
      const res = await withTimeout(
        createMessageAction({ ...vars, signature: item.sig ?? undefined }),
        20_000,
      )
      if (!('data' in res) || !res.data) {
        const code = 'code' in res && res.code ? String(res.code) : ''
        return {
          error: ('error' in res && res.error) || 'Refusé',
          retryable: RETRYABLE_CODES.has(code),
        }
      }
      // Cache AVANT de rendre la main : le moteur vide l'outbox juste après, sans clignotement
      const { created: _created, ...server } = res.data
      insertMessage(queryClient, item.channelId, {
        ...(mapMessageUser(userRef.current) ?? {}),
        ...messageEntityPatch(vars),
        ...server,
      } as { id: string })
      return { data: res.data }
    }

    // Source unique des canaux actifs : hello, known et acceptsChannel. Les canaux imposés par
    // connectLan (profil métier) priment sur la liste du provider, utilisée en repli.
    let imposed: string[] | null = null
    const activeChannels = () => imposed ?? channelsRef.current

    const engine = createChatSync({
      userId: user.id,
      userName: user.name ?? null,
      outbox,
      inbox,
      sendToServer,
      onChange: bump,
      acceptsChannel: (id) => activeChannels().includes(id),
      // Signeur fourni par l'app : lu via la ref pour ne pas recréer le moteur s'il change.
      // Sans signeur à la création, le moteur reste sans signature (sig null).
      sign: signRef.current ? (payload) => (signRef.current as Signer)(payload) : undefined,
      // Une seule fois par message retiré de l'outbox : diffusion temps réel avec la date officielle, puis notification push.
      // S'exécute à chaque onSent (y compris en cas de rejeu avec created: false si l'ack précédent s'était perdu).
      onSent: (item, data) => {
        const { createdAt } = (data ?? {}) as { createdAt?: string | Date }
        const createdAtIso = createdAt ? new Date(createdAt).toISOString() : item.createdAt
        void broadcastSent(item.channelId, {
          id: item.id,
          content: item.content,
          parentId: item.parentId,
          createdAt: createdAtIso,
        })?.catch(() => {})
        notifyChannelMembersAction({
          channelId: item.channelId,
          messageId: item.id,
        }).catch(() => {})
      },
    })

    const forget = () => {
      try {
        sessionStorage.removeItem(LAN_KEY)
      } catch {
        /* indisponible */
      }
    }

    let detachLan: (() => void) | undefined
    const connectLan = (p: Pairing, opts?: { channels?: string[] }) => {
      detachLan?.()
      detachLan = undefined // sans cela, resume() croirait une séance encore active
      imposed = opts?.channels?.length ? [...opts.channels] : null

      // Même garde que resume() : sans canal, le relais refuserait le hello (not_member, définitif)
      // et la séance serait effacée à tort. On la mémorise : resume() la reprendra à l'arrivée de la liste.
      const channels = activeChannels()
      if (!channels.length) {
        saveLan(p, imposed)
        setLan({ status: 'closed', failure: 'no_channels', pairing: p, omitted: 0 })
        return
      }

      // Sauvegardée AVANT attach : un refus immédiat (`unsupported`) appelle forget() pendant
      // attach, et ce forget() doit avoir le dernier mot.
      saveLan(p, imposed)

      const transport = createLanTransport({
        url: p.url,
        token: p.token,
        userId: user.id,
        name: userRef.current.name,
        channels,
        known: () => inbox.knownIds(activeChannels()),
        WebSocketImpl: webSocketRef.current,
      })
      // Abonné AVANT attach : le premier « connecting » n'est pas manqué
      const offStatus = transport.onStatus((status) => {
        const failure = transport.failure?.() ?? null
        if (failure) {
          forget() // un code refusé ne doit pas être rejoué au rechargement
          imposed = null // la séance est morte : les canaux imposés ne filtrent plus rien
        }
        setLan({ status, failure, pairing: p, omitted: transport.omitted?.() ?? 0 })
      })
      const detach = engine.attach(transport)
      detachLan = () => {
        offStatus()
        detach()
      }
      // État réel du transport (un refus synchrone a déjà posé sa cause), jamais écrasé par du neuf
      setLan({
        status: transport.status(),
        failure: transport.failure?.() ?? null,
        pairing: p,
        omitted: transport.omitted?.() ?? 0,
      })
    }

    const disconnectLan = () => {
      detachLan?.()
      detachLan = undefined
      imposed = null
      forget()
      setLan(LAN_IDLE)
    }

    const offOutbox = outbox.subscribe(bump)
    // Retour en ligne (réseau revenu OU Internet réactivé par l'utilisateur) : envoi immédiat de
    // l'outbox, sans attendre le minuteur du moteur. onlineManager remplace l'écouteur `online`
    // du navigateur : il intègre l'interrupteur Internet.
    const offOnline = onlineManager.subscribe((online) => {
      if (online) void engine.flush()
    })
    engine.start() // envoie aussi ce qui attendait avant la fermeture de l'app

    // Reprise après rechargement. Sans aucun canal (démarrage à froid, liste pas encore chargée),
    // le relais refuserait le hello (not_member, définitif) : on attend que la liste arrive.
    const resume = () => {
      if (detachLan) return
      const saved = loadLan()
      if (!saved || !(saved.channels ?? channelsRef.current).length) return
      connectLan(saved.pairing, saved.channels ? { channels: saved.channels } : undefined)
    }
    resumeRef.current = resume
    resume()

    setCtx({
      engine,
      outbox,
      inbox,
      connectLan,
      disconnectLan,
      confirm: async (ids) => {
        await inbox.confirm(ids)
        bump()
      },
    })
    return () => {
      resumeRef.current = null
      offOnline()
      offOutbox()
      detachLan?.()
      engine.stop()
      outbox.close()
      setLan(LAN_IDLE)
      setCtx(null)
    }
  }, [user.id, queryClient]) // userRef/channelsRef : valeurs courantes, sans recréer le moteur

  // La liste des canaux arrive après le montage : reprise d'une séance locale en attente
  useEffect(() => {
    resumeRef.current?.()
  }, [channelIds.length])

  return (
    <ChatSyncContext.Provider value={ctx ? { ...ctx, version, lan } : null}>
      {children}
    </ChatSyncContext.Provider>
  )
}
```

**À vérifier de ton côté (rien n'a été exécuté)**
- `createMessageAction` passe `input` tel quel à `v.safeParse` (lu) et `parsed.output` à `createMessage` (lu). `signature` y arrive donc décodée en `Uint8Array`, sans toucher à `message.mutations.ts` côté action.
- `createMessage` passe `data` entier à `checkSignature`, qui n'utilise que les champs listés. Si TypeScript se plaint du type, `parentId: string | null | undefined` est déjà accepté.
- `Buffer` n'existe que côté serveur, ce qui convient pour `validation.ts` tant qu'il n'est importé que par des actions serveur. S'il est aussi importé côté client, remplace par `Uint8Array.from(atob(s), (c) => c.charCodeAt(0))`.
- Si `v.base64` n'existe pas dans ta version de valibot, supprime cette ligne : `v.length(88)` plus l'échec de décodage à la vérification donnent le même résultat.

 les tests: (`checkSignature` : signature valide, mauvais auteur, clé inconnue, rejeu après révocation).