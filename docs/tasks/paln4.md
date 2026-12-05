Plan validé, voici les fichiers complets. Un seul écart par rapport au plan : dans `ChatSyncProvider`, `sign` devient une prop injectée, comme `webSocketImpl`. Ce provider vit dans `apps/web`, qui n'a peut-être pas `@attendancy/auth` en dépendance. L'app qui détient la clé (l'app Tauri) passe `sign={createDeviceSigner()}`, et le web continue sans signature.

```typescript
//packages\auth\src\device\base64.ts
// Base64 standard AVEC padding (pas base64url) : c'est le format attendu par
// publicKeySchema côté serveur (32 octets = 43 caractères + "=") et celui que l'étape 3
// décodera avec Buffer.from(valeur, 'base64'). Réservé aux petites charges (clé, signature).
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// Lève une exception si la chaîne n'est pas du base64 valide : l'appelant décide quoi faire
export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
```

```typescript
//packages\auth\src\device\id.ts
const DEVICE_ID_KEY = "attendancy-device-id";

export function getDeviceId(): string {
  const current = localStorage.getItem(DEVICE_ID_KEY);
  if (current) return current;

  const deviceId = crypto.randomUUID();
  localStorage.setItem(DEVICE_ID_KEY, deviceId);
  return deviceId;
}
```

```typescript
//packages\auth\src\device\signing-key.ts
import * as ed from "@noble/ed25519";
import { base64ToBytes, bytesToBase64 } from "./base64";

// Clé de signature Ed25519 de l'APPAREIL : une paire par appareil, partagée par tous les
// comptes qui s'y connectent (comme le deviceId). Choix assumé pour que le salon LAN pur,
// qui n'a pas de userId, puisse signer avec la même clé.
// TODO (LAN pur) : revoir ce choix avec le userId. Tant que la clé est commune, un compte
// ne doit jamais être cru sur son seul authorId : le serveur impose authorId depuis le jeton.
//
// V1 : la clé privée vit en localStorage, donc lisible par tout script de l'origine (une XSS
// suffirait à signer à notre place). WebCrypto n'offre pas Ed25519 sur les vieux WebView
// Android, d'où @noble/ed25519. Un stockage natif sécurisé pourra remplacer ce module sans
// toucher aux appelants : la clé privée ne sort jamais d'ici.
const SIGNING_KEY_STORAGE = "attendancy-device-signing-key-v1";
const PRIVATE_KEY_LENGTH = 32;

// Lit la clé privée, ou en crée une. Une valeur illisible ou de mauvaise taille est remplacée :
// le serveur signalera alors un `publicKeyMismatch` au prochain login (clé déjà enregistrée).
function loadOrCreatePrivateKey(): Uint8Array {
  const stored = localStorage.getItem(SIGNING_KEY_STORAGE);
  if (stored) {
    try {
      const bytes = base64ToBytes(stored);
      if (bytes.length === PRIVATE_KEY_LENGTH) return bytes;
    } catch {
      /* base64 invalide : on en recrée une */
    }
  }
  const created = ed.utils.randomSecretKey();
  localStorage.setItem(SIGNING_KEY_STORAGE, bytesToBase64(created));
  return created;
}

// Clé publique en base64, à envoyer au serveur (UserDevice.publicKey).
// Async : les variantes synchrones de noble exigent de configurer un SHA-512 à la main.
export async function getDevicePublicKey(): Promise<string> {
  return bytesToBase64(await ed.getPublicKeyAsync(loadOrCreatePrivateKey()));
}

// Signeur à injecter dans createChatSync({ sign }) ou createLanRoom({ sign }).
// La clé est lue à chaque signature, pas à la création : construire le signeur ne peut
// jamais échouer, une erreur de stockage ne remonte qu'au moment de signer.
export function createDeviceSigner(): (payload: Uint8Array) => Promise<string> {
  return async (payload) =>
    bytesToBase64(await ed.signAsync(payload, loadOrCreatePrivateKey()));
}
```

```typescript
//packages\auth\src\device\index.ts
export { getDeviceId } from "./id";
export { getDevicePublicKey, createDeviceSigner } from "./signing-key";
```

```typescript
//packages\auth\src\index.ts
export { AuthProvider, useAuth } from "./AuthProvider";
export { useAuthUser } from "./useAuthUser";
export {
  getSessionState,
  getToken,
  isAuthenticated,
  type SessionState,
} from "./session";
export { requireAuth, requireGuest, type AuthRouterContext } from "./guards";
export { supabase } from "./supabase";
export { api } from "./api";
export { login, logout, signupPersonal } from "./actions";

export { useIsOffline } from "./hooks";
export { AUTH_CACHE_KEYS } from "./cache";
export { getDeviceId, getDevicePublicKey, createDeviceSigner } from "./device";
```

```typescript
//packages\auth\src\actions\login.ts
import { supabase } from "../supabase";
import { api } from "../api";
import { getDeviceId, getDevicePublicKey } from "../device";
import { AUTH_CACHE_KEYS } from "../cache";
import { claimLocalData, queryClient } from "@attendancy/cache";

export async function login({
  email,
  password,
}: {
  email: string;
  password: string;
}) {
  queryClient.removeQueries({ queryKey: AUTH_CACHE_KEYS.CURRENT_USER_ROOT });
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) return "Email ou mot de passe incorrect";
  // avant le premier écran : un autre utilisateur ne voit jamais le cache du précédent
  await claimLocalData(data.user.id);

  try {
    // Si la clé est indisponible (crypto ou stockage), la connexion continue et l'appareil
    // est enregistré sans clé : publicKey est optionnelle côté serveur.
    let publicKey: string | undefined;
    try {
      publicKey = await getDevicePublicKey();
    } catch (error) {
      console.warn("[login] clé d'appareil indisponible:", error);
    }

    const result = await api.registerDeviceAction({
      deviceId: getDeviceId(),
      publicKey,
    });
    if ("error" in result) {
      console.warn("[login] appareil non enregistré:", result.error);
    } else if (result.data.publicKeyMismatch) {
      // Le serveur garde l'ancienne clé : les messages signés avec la nouvelle seront refusés
      // tant que l'appareil n'est pas ré-enrôlé par la rotation explicite.
      console.warn("[login] clé d'appareil différente de celle enregistrée");
    }
  } catch (error) {
    console.warn("[login] appareil non enregistré:", error);
  }

  return null;
}
```

```typescript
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
  ...(MESSAGE.RETRYABLE_CODES as readonly string[]), // ex: PARENT_MISSING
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
      const res = await withTimeout(createMessageAction(vars), 20_000)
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
  }, [user.id, queryClient]) // userRef/channelsRef/signRef : valeurs courantes, sans recréer le moteur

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

À faire de ton côté :
- Supprimer l'ancien `packages/auth/src/device-id.ts` et corriger les imports restants vers `./device`.
- Dans l'app Tauri, passer `sign={createDeviceSigner()}` au provider. Pour éviter de recréer le signeur à chaque rendu, appelle-le une fois au niveau du module et passe cette constante.
- Un utilisateur déjà connecté ne repasse pas par `login()`, donc sa clé n'est pas encore enregistrée sur le serveur. L'étape 3 devra gérer ce cas.