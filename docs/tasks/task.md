Lot 1 validé (23/23). Je lis maintenant uniquement les fichiers du lot 2.

Je vérifie d'où vient `orgId` côté serveur, pour que le client s'abonne au même sujet `bridge:<orgId>`, puis je livre le lot 2.

Lot 2 livré. Je n'ai lancé aucun test ni build, comme convenu : les commandes à exécuter sont en fin de message.

## Écarts avec le plan à valider

- **Signal côté descente.** Le contrôleur reçoit une dépendance `signal.subscribe(onWake, onConnection)` plutôt qu'une méthode publique `wake()`. Le cycle de vie est ainsi géré au même endroit (`start` / `stop`) et `wake` reste interne.
- **Délais de regroupement.** Le plancher `gap` (3 s) vaut pour tout le contrôleur, pas par canal. Le premier signal attend `coalesce` (0,5 s) avant la lecture.
- **Signal reçu pendant une lecture.** Il déclenche la relecture au plus tard après `gap`, sans perte.
- **Anti-écho.** Un message envoyé par le même utilisateur depuis un autre appareil ne réveille pas l'hôte. Il est rattrapé par le cycle de sécurité (~45 s).
- **Identifiant d'organisation.** Le client le lit dans `useAuthUser().organization.id`, la même source que `authAccess` côté serveur. Sans `orgId`, le pont reste au minuteur seul.
- **Garde ajoutée dans `read`.** Une lecture ciblée sans canal à lire (tous écartés) ne fait rien, au lieu d'émettre un cycle vide.
- **`MUTATIONS.md`.** J'ai ajouté une première ligne `<!-- chemin -->` comme dans `CLAUDE.md`, et mis à jour B5 et B7.

## Serveur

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

// Pont LAN : signal « un message vient d'arriver ». Temps réel léger, sans le message : seulement
// { channelId, by }. Il avance le moment de la lecture, jamais ne la remplace (voir signal.ts).
// Un sujet unique par organisation, partagé par l'émetteur (serveur) et les hôtes (apps/chat).
export const BRIDGE_SIGNAL_EVENT = 'wake'
// Durée maximale d'une émission (millisecondes)
export const BRIDGE_SIGNAL_TIMEOUT = 3_000
export const bridgeTopic = (orgId: string) => `bridge:${orgId}`
```

```ts
//apps/web/src/services/message/signal.ts
import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { BRIDGE_SIGNAL_EVENT, BRIDGE_SIGNAL_TIMEOUT, bridgeTopic } from './constants'

// Signal du pont : après l'enregistrement d'un message, prévient les hôtes de l'organisation qu'un
// canal a du nouveau, pour qu'ils le lisent tout de suite au lieu d'attendre leur minuteur.
//
// Le serveur reste la source de vérité : le signal ne transporte aucun message et n'est jamais
// attendu. Il part APRÈS la réponse (after) ; toute erreur est ignorée, le pont rattrape au cycle
// de sécurité. Ce fichier n'est PAS une action serveur : aucune fonction ici n'est appelable du client.
//
// Un client Supabase sans état (clé de service) : createAdminClient dépend de cookies(), absent
// d'un travail différé. Durées en millisecondes (voir constants.ts).

export type BridgeSignalInput = {
  orgId: string
  // Qui a envoyé : l'envoyeur de la session. Son hôte ignore son propre signal (anti-écho).
  by: string
  channelIds: readonly string[]
}

async function emit({ orgId, by, channelIds }: BridgeSignalInput) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const channel = client.channel(bridgeTopic(orgId))
  try {
    // Un signal par canal : l'échec de l'un n'empêche pas les autres
    await Promise.allSettled(
      channelIds.map((channelId) =>
        channel.httpSend(BRIDGE_SIGNAL_EVENT, { channelId, by }, { timeout: BRIDGE_SIGNAL_TIMEOUT }),
      ),
    )
  } finally {
    try {
      await client.removeChannel(channel)
    } catch {
      /* la fermeture ne change rien au résultat */
    }
  }
}

// À appeler quand au moins un message vient d'être CRÉÉ (pas un rejeu). Un seul signal par canal
// distinct, même si plusieurs messages d'un lot y sont arrivés. Ne rejette jamais.
export function signalBridge(input: BridgeSignalInput) {
  const channelIds = [...new Set(input.channelIds)]
  if (channelIds.length === 0) return
  const task = () => emit({ ...input, channelIds }).catch(() => {})
  try {
    after(task)
  } catch {
    // Hors requête (tests, script) : after() n'est pas disponible. Le signal est facultatif.
  }
}
```

```ts
//apps/web/src/services/message/actions/message.mutations.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS, ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import { createMessageSchema, updateMessageSchema } from '../validation'
import type { CreateMessageInput, UpdateMessageInput } from '../validation'
import { createMessage, removeMessage, updateMessage } from '../database'
import { signalBridge } from '../signal'

// Envoi d'un message. Idempotent : le client fournit l'id, un rejeu renvoie
// { id, created: false } sans rien écrire. L'identité (user, org) vient de la
// session, jamais de l'entrée.
export async function createMessageAction(input: CreateMessageInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error, code: auth.code }
  const { user, orgId } = auth.data

  const parsed = v.safeParse(createMessageSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION }
  }

  try {
    const message = await createMessage({
      ...parsed.output,
      userId: user.id,
      orgId,
    })
    // Signal du pont (après la réponse) : seulement pour un vrai nouveau message, pas un rejeu
    if (message.created) signalBridge({ orgId, by: user.id, channelIds: [parsed.output.channelId] })
    return { data: message }
  } catch (e) {
    return buildError(e)
  }
}

export async function updateMessageAction(input: UpdateMessageInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { user } = auth.data

  const parsed = v.safeParse(updateMessageSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    return { data: await updateMessage(parsed.output.messageId, user.id, parsed.output.data) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

export async function removeMessageAction(messageId: string) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { user } = auth.data

  try {
    return { data: await removeMessage(messageId, user.id) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}
```

```ts
//apps/web/src/services/message/actions/message.relayed.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS, ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import { relayedBatchSchema, relayedMessageSchema } from '../validation'
import type { RelayedBatchInput } from '../validation'
import { createRelayedMessage } from '../database'
import { signalBridge } from '../signal'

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
//
// Signal du pont : un seul par canal où au moins un message vient d'être créé (pas un rejeu), émis
// après la réponse. `by` est l'envoyeur (le pont qui remonte) : il n'a pas à relire ce qu'il envoie.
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
  const createdIn = new Set<string>()
  for (const raw of batch.output) {
    const parsed = v.safeParse(relayedMessageSchema, raw)
    if (!parsed.success) {
      const id =
        typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string' ? raw.id : null
      results.push({ id, error: parsed.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION })
      continue
    }
    try {
      const data = await createRelayedMessage({ ...parsed.output, uploaderId: user.id, orgId })
      results.push({ id: parsed.output.id, data })
      if (data.created) createdIn.add(parsed.output.channelId)
    } catch (e) {
      results.push({ id: parsed.output.id, ...buildError(e) })
    }
  }
  if (createdIn.size > 0) signalBridge({ orgId, by: user.id, channelIds: [...createdIn] })
  return { data: results }
}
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
| `constants.ts` | Pages du chat ; constantes du pont (`BRIDGE_*`, durées en millisecondes) ; sujet et événement du signal (`bridgeTopic`, `BRIDGE_SIGNAL_*`) |
| `signal.ts` | Signal Realtime « un message est arrivé » (`signalBridge`), client Supabase sans état, émis après la réponse. PAS une action serveur |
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
- Signal du pont : émis par `createMessageAction` et `createRelayedMessagesAction` seulement quand
  un message est CRÉÉ (`created: true`, jamais un rejeu), un par canal distinct, après la réponse
  (`after`), erreurs ignorées. Il ne transporte que `{ channelId, by }` sur `bridge:<orgId>` et ne
  remplace jamais la lecture par curseur : le pont relit de toute façon à son cycle de sécurité.
  Toute nouvelle voie d'insertion d'un message doit l'émettre.

## Points d'extension

- ⚠ `MESSAGE.SIGNATURE_REQUIRED` : passer à `true` quand tous les clients signent.
- ⚠ Propagation des modifications et suppressions au LAN : hors périmètre du pont (messages seulement).
- ⚠ Le sujet `bridge:<orgId>` est public (pas de `private: true` ni de RLS sur `realtime.messages`) :
  à durcir avec le chantier sécurité. Il ne porte aucun contenu de message.
```

## Moteur de descente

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
// Durées (interval, maxInterval, safety, coalesce, gap, delay) : en millisecondes.
//
// Cycle COMPLET : lecture des canaux par lots (un curseur par canal, tenu en mémoire), puis
// insertion des messages un à un. Le curseur d'un canal n'avance qu'une fois SA page entièrement
// traitée. Une page pleine (`more`) est relue tout de suite, dans la limite de maxChain lectures
// d'affilée. Une lecture qui échoue (réseau...) rallonge le délai (x2 à chaque échec, plafonné).
// Internet désactivé : aucune lecture, aucun cycle planifié ; il reprend au retour d'Internet.
//
// Signal (optionnel) : un canal temps réel léger dit « un message vient d'arriver dans ce canal »,
// sans le transporter. Il ne remplace jamais la lecture par curseur, qui reste la source de vérité :
// il ne fait qu'avancer le moment de la lire.
// - Signal reçu : seul le canal concerné est relu (cycle CIBLÉ), après `coalesce` pour regrouper
//   une rafale (la fenêtre n'est pas repoussée par les signaux suivants), et pas plus d'une lecture
//   ciblée par `gap` (chaque lecture relit aussi le chevauchement du curseur côté serveur : trop
//   rapprochées, elles retransféreraient les mêmes messages). Un signal reçu pendant une lecture
//   n'est pas perdu : il déclenche une relecture juste après, dans la limite de `gap`. Un signal est
//   ignoré tant que le premier cycle complet n'a pas réussi, pendant un recul après échec, pour un
//   canal écarté ou qui n'est pas à l'hôte, et Internet coupé.
// - Signal connecté : le cycle complet n'est plus qu'un filet de sécurité, espacé de `safety`
//   (un signal manqué est rattrapé à ce moment). Signal absent ou coupé : rythme normal (`interval`),
//   donc jamais pire que sans signal.
// - À chaque (re)connexion du signal : cycle complet immédiat, car les signaux émis pendant la
//   coupure sont perdus.
// - Le délai croissant après échec reste toujours prioritaire : aucun signal ne le contourne.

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
  // Fin d'un cycle (complet ou ciblé) : messages lus, insérés (nouveaux), déjà connus du relais,
  // sautés (refusés)
  | { kind: 'cycle'; channels: number; fetched: number; posted: number; known: number; skipped: number }
  // Canal écarté pour la séance (refusé par le serveur ou par le relais)
  | { kind: 'channel_parked'; channelId: string }
  // Canal non traité ce cycle (erreur du serveur ou refus inconnu du relais) : curseur gardé
  | { kind: 'channel_failed'; channelId: string; reason: string }
  // Lecture impossible (réseau...) : prochaine tentative dans `delay`
  | { kind: 'fetch_failed'; reason: string; delay: number }
  // Le pont s'est arrêté de lui-même
  | { kind: 'stopped'; reason: string }

// Canal de signal, fourni par l'appelant (temps réel, hors de ce module).
// `onWake(channelId)` : un message vient d'arriver dans ce canal. `onConnection(connected)` : la
// liaison est établie ou perdue. Rend la fonction de désabonnement.
export type BridgeSignal = {
  subscribe: (onWake: (channelId: string) => void, onConnection: (connected: boolean) => void) => () => void
}

export type BridgeDownDeps<Cursor> = {
  // Canaux à lire, relus à chaque cycle
  channels: () => string[]
  // Lit un lot de canaux. Rejette si la lecture entière échoue.
  fetch: (requests: BridgeRequest<Cursor>[]) => Promise<BridgeOutcome<Cursor>[]>
  // Insère dans le relais LAN. true = nouveau, false = déjà connu. Rejette avec la raison du refus.
  post: (env: Envelope) => Promise<boolean>
  // Interrupteur Internet de l'application
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
  // Signal d'arrivée de messages. Absent : lecture au minuteur seul.
  signal?: BridgeSignal
  interval?: number
  maxInterval?: number
  // Délai entre deux cycles complets quand le signal est connecté (filet de sécurité)
  safety?: number
  // Regroupement d'une rafale de signaux avant la lecture ciblée
  coalesce?: number
  // Écart minimal entre deux lectures ciblées
  gap?: number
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
    signal,
    interval = 10_000,
    maxInterval = 60_000,
    safety = 45_000,
    coalesce = 500,
    gap = 3_000,
    batchSize = 20,
    maxChain = 20,
    onEvent,
  } = deps

  const cursors = new Map<string, Cursor>()
  const parked = new Set<string>()
  // Canaux signalés, pas encore relus
  const woken = new Set<string>()
  let active = false
  // Chaque start() ouvre une génération : un cycle en vol après stop() ne livre ni ne planifie rien
  let generation = 0
  let inFlight = -1
  let failures = 0
  let chain = 0
  // Le signal est-il connecté ? Un cycle complet a-t-il déjà réussi (les curseurs existent) ?
  let connected = false
  let caughtUp = false
  // Instants (Date.now) : prochain cycle complet, premier signal non servi, dernière lecture ciblée
  let fullDue = 0
  let wakeSince = 0
  let lastWake = 0
  // Page pleine d'une lecture ciblée : relire tout de suite, sans attendre `gap`
  let urgent = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let unsubscribe: (() => void) | undefined
  let unsubscribeSignal: (() => void) | undefined

  // Informatif : aucun comportement n'en dépend
  const emit = (e: BridgeEvent) => {
    try {
      onEvent?.(e)
    } catch {
      /* un observateur défaillant n'arrête pas le pont */
    }
  }

  // Planifie le prochain passage : le plus proche du cycle complet et de la lecture ciblée.
  // Rien n'est planifié à l'arrêt ni Internet coupé (le retour d'Internet replanifie).
  function plan() {
    clearTimeout(timer)
    timer = undefined
    if (!active || !internet.enabled()) return
    const now = Date.now()
    let due = fullDue
    // Pas de lecture ciblée pendant un recul après échec : le cycle complet reprendra
    if (woken.size > 0 && failures === 0) {
      const wakeDue = urgent ? now : Math.max(wakeSince + coalesce, lastWake + gap)
      due = Math.min(due, wakeDue)
    }
    const mine = generation
    timer = setTimeout(() => void cycle(mine), Math.max(0, due - now))
  }

  // Replanifie, sauf si un cycle est en vol : il replanifie lui-même en finissant
  function replan() {
    if (inFlight !== generation) plan()
  }

  function stop() {
    if (!active) return
    active = false
    generation += 1
    clearTimeout(timer)
    timer = undefined
    unsubscribe?.()
    unsubscribe = undefined
    unsubscribeSignal?.()
    unsubscribeSignal = undefined
    woken.clear()
    connected = false
  }

  function start() {
    if (active) return
    active = true
    generation += 1
    cursors.clear()
    parked.clear()
    woken.clear()
    failures = 0
    chain = 0
    connected = false
    caughtUp = false
    fullDue = 0
    wakeSince = 0
    lastWake = 0
    urgent = false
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
      fullDue = 0
      replan()
    })
    unsubscribeSignal = signal?.subscribe(wake, connection)
    plan()
  }

  // Un message est arrivé dans ce canal : le relire bientôt
  function wake(channelId: string) {
    if (!active || !caughtUp || failures > 0 || !internet.enabled()) return
    if (parked.has(channelId) || !channels().includes(channelId)) return
    // Début de la fenêtre de regroupement : posé au PREMIER signal seulement, jamais repoussé
    if (woken.size === 0) wakeSince = Date.now()
    woken.add(channelId)
    replan()
  }

  // Le signal s'est connecté ou perdu
  function connection(isConnected: boolean) {
    if (!active) return
    connected = isConnected
    if (isConnected) {
      // Les signaux émis pendant la coupure sont perdus : un cycle complet maintenant. Avant le
      // premier cycle, il est déjà planifié ; pendant un recul après échec, on le respecte.
      if (caughtUp && failures === 0) {
        fullDue = Date.now()
        chain = 0
      }
    } else {
      // Plus de signal : retour au rythme normal
      fullDue = Math.min(fullDue, Date.now() + interval)
    }
    replan()
  }

  async function cycle(mine: number) {
    if (mine !== generation || inFlight === mine) return
    inFlight = mine
    try {
      // Cycle complet dès que son heure est venue, sinon lecture ciblée des canaux signalés
      await read(mine, Date.now() >= fullDue)
    } finally {
      if (inFlight === mine) inFlight = -1
    }
    // Arrêté en route : rien à planifier. Internet coupé : plan() n'arme rien.
    if (mine === generation) plan()
  }

  // Lit les canaux demandés par lots. Rend ceux dont la page est pleine, ou null : arrêté en route.
  // Rejette si une lecture échoue.
  async function readChannels(
    mine: number,
    wanted: string[],
    stats: { fetched: number; posted: number; known: number; skipped: number },
  ): Promise<string[] | null> {
    const more: string[] = []
    for (let i = 0; i < wanted.length; i += batchSize) {
      const requests = wanted
        .slice(i, i + batchSize)
        .map((channelId) => ({ channelId, cursor: cursors.get(channelId) }))
      const outcomes = await fetch(requests)
      if (mine !== generation) return null
      for (const outcome of outcomes) {
        const flow = await ingest(mine, outcome, stats)
        if (flow === 'stop') return null
        if (flow === 'more') more.push(outcome.channelId)
      }
    }
    return more
  }

  // Un cycle. Il fixe lui-même l'heure du prochain cycle complet (fullDue) ; plan() fait le reste.
  async function read(mine: number, full: boolean) {
    if (!internet.enabled()) return
    const stats = { channels: 0, fetched: 0, posted: 0, known: 0, skipped: 0 }
    let wanted: string[]
    // Un cycle complet couvre aussi les canaux signalés : ils ne sont plus à relire
    const targeted = [...woken]
    woken.clear()
    wakeSince = 0
    urgent = false
    if (full) {
      wanted = channels().filter((id) => !parked.has(id))
    } else {
      wanted = targeted.filter((id) => !parked.has(id))
      // Rien à lire (canaux écartés depuis) : pas de cycle à vide
      if (wanted.length === 0) return
      lastWake = Date.now()
    }
    stats.channels = wanted.length

    let more: string[]
    try {
      const result = await readChannels(mine, wanted, stats)
      if (result === null) return
      more = result
    } catch (e) {
      failures += 1
      const delay = Math.min(interval * 2 ** failures, maxInterval)
      // Le recul vaut pour tout : le cycle complet qui suit relira aussi les canaux signalés
      fullDue = Date.now() + delay
      emit({ kind: 'fetch_failed', reason: reasonOf(e), delay })
      return
    }
    failures = 0
    emit({ kind: 'cycle', ...stats })

    if (full) {
      caughtUp = true
      // Page pleine : relire tout de suite, mais pas indéfiniment
      if (more.length > 0 && chain < maxChain) {
        chain += 1
        fullDue = Date.now()
      } else {
        chain = 0
        fullDue = Date.now() + (connected ? safety : interval)
      }
      return
    }

    // Lecture ciblée : seuls les canaux à page pleine sont relus, tout de suite et dans la limite
    // de maxChain ; au-delà ils attendent `gap` comme un nouveau signal.
    if (more.length === 0) {
      chain = 0
      return
    }
    more.forEach((id) => woken.add(id))
    wakeSince = Date.now()
    if (chain < maxChain) {
      chain += 1
      urgent = true
    } else {
      chain = 0
    }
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
  BridgeSignal,
} from './bridge-down'
export { createBridgeUp } from './bridge-up'
export type { BridgeUp, BridgeUpDeps, BridgeUpEvent, BridgeUpResult, BridgeUpVerdict } from './bridge-up'
export { envelopeVolume } from './volume'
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

## App Tauri

```ts
//apps/chat/src/lan/bridge-signal.ts
import type { BridgeSignal } from '@attendancy/chat'

// Signal du pont côté hôte : écoute le sujet temps réel de l'organisation et dit au moteur de
// descente « un message vient d'arriver dans ce canal » (voir packages/chat/src/bridge-down.ts).
// Le signal ne transporte aucun message : la lecture par curseur reste la source de vérité.
//
// Module pur : aucun import de l'app, le client temps réel est INJECTÉ (forme minimale ci-dessous,
// que le client Supabase satisfait). Testable seul.
//
// - Filtre : ignore ses propres envois (`by` = l'hôte : anti-écho) et les canaux qui ne sont pas à
//   l'hôte ; une charge mal formée est ignorée.
// - Cycle de vie : le canal est fermé (removeChannel) dès qu'Internet est désactivé (le garde de
//   fetch ne protège pas le WebSocket temps réel) et à l'arrêt ; rouvert au retour d'Internet.
//   La perte et le retour de la liaison sont signalés (onConnection), le moteur en tire son rythme.

// Forme minimale d'un canal temps réel (broadcast)
export type SignalChannel = {
  on: (
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { payload?: unknown }) => void,
  ) => SignalChannel
  subscribe: (callback: (status: string) => void) => unknown
}

export type SignalClient = {
  channel: (topic: string) => SignalChannel
  removeChannel: (channel: SignalChannel) => Promise<unknown>
}

export type BridgeSignalOptions = {
  client: SignalClient
  // Sujet et événement : partagés avec l'émetteur serveur (services/message/constants.ts)
  topic: string
  event: string
  // Identité de l'hôte : ses propres signaux sont ignorés
  selfUserId: string
  // Canaux de l'hôte, relus à chaque signal
  channels: () => string[]
  // Interrupteur Internet de l'application
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
}

export function createBridgeSignal(options: BridgeSignalOptions): BridgeSignal {
  const { client, topic, event, selfUserId, channels, internet } = options

  return {
    subscribe(onWake, onConnection) {
      // Le canal ouvert, ou null. Un événement d'un canal déjà fermé ne compte plus.
      let current: SignalChannel | null = null
      let stopped = false

      const close = () => {
        const channel = current
        if (!channel) return
        current = null
        try {
          void Promise.resolve(client.removeChannel(channel)).catch(() => {})
        } catch {
          /* la fermeture ne change rien au résultat */
        }
      }

      const open = () => {
        if (stopped || current || !internet.enabled()) return
        const channel = client.channel(topic)
        current = channel
        channel
          .on('broadcast', { event }, (message) => {
            if (current !== channel) return
            const payload = message.payload
            if (!payload || typeof payload !== 'object') return
            const { channelId, by } = payload as { channelId?: unknown; by?: unknown }
            if (typeof channelId !== 'string' || typeof by !== 'string') return
            if (by === selfUserId || !channels().includes(channelId)) return
            onWake(channelId)
          })
          .subscribe((status) => {
            if (current !== channel) return
            onConnection(status === 'SUBSCRIBED')
          })
      }

      const stopInternet = internet.subscribe(() => {
        if (internet.enabled()) {
          open()
          return
        }
        const wasOpen = current !== null
        close()
        if (wasOpen) onConnection(false)
      })
      open()

      return () => {
        stopped = true
        stopInternet()
        close()
      }
    },
  }
}
```

```ts
//apps/chat/src/lan/bridge.ts
import {
  createBridgeDown,
  createBridgeUp,
  envelopeVolume,
  type BridgeDown,
  type BridgeEvent,
  type BridgeOutcome,
  type BridgeUp,
  type BridgeUpEvent,
  type Envelope,
} from '@attendancy/chat'
import { supabase } from '@attendancy/auth'
import { isInternetEnabled, subscribeInternet } from '@attendancy/cache'
import { ERROR_CODES } from '@/config/constants'
import { createRelayedMessagesAction, getBridgeMessagesAction } from '@/services/message/actions'
import { BRIDGE_SIGNAL_EVENT, bridgeTopic } from '@/services/message/constants'
import { MESSAGE } from '@/services/message/policy'
import { tauriHostBridge, tauriHostRelayed } from '../native/host'
import { pickCatchUp, toOutcomes, toRelayedInput, toVerdicts, type BridgeCursor } from './bridge-map'
import { createBridgeSignal, type SignalClient } from './bridge-signal'
import { readBridgeEnabled, storeBridgeEnabled } from './local-prefs'

// Pont LAN, deux sens : branche les moteurs génériques (packages/chat) sur le serveur central et
// sur le relais de l'hôte.
// - descente : getBridgeMessagesAction -> lan_host_post_relayed (createBridgeDown) ;
// - montée : messages reçus du LAN (HostBridge.onMessage) -> createRelayedMessagesAction (createBridgeUp).
// Store hors React, comme session.ts : un seul pont à la fois.
//
// Le pont suit la vie du relais d'une séance /local (voir LocalHostProvider), sauf si
// l'utilisateur l'a coupé (setBridgeEnabled, préférence gardée sur l'appareil, actif par défaut).
// Le salon autonome /lan est exclu : pas de compte, donc rien à lire ni à écrire sur le serveur.
// Il s'arrête de lui-même quand Internet est désactivé (phase 'paused'), et reprend quand il revient.
//
// Volumes : en octets (voir packages/chat/src/volume.ts). Descente : ce qui a été LU sur le
// serveur ; montée : ce qui a été ENVOYÉ avec succès. Les compteurs repartent de zéro à chaque
// démarrage du pont (relais rouvert, pont rallumé).
//
// Rattrapage de la montée : la montée n'écoute que les messages reçus EN DIRECT. À chaque démarrage
// du pont, le relais peut déjà garder des messages du LAN que le serveur n'a jamais vus (reçus avant
// le pont, pendant qu'il était coupé, ou avant un rechargement de l'interface). Une fois, après le
// premier cycle de descente réussi, l'instantané du relais est donc relu et proposé à la montée,
// moins ce que la descente a déjà lu sur le serveur et les messages de l'hôte (voir pickCatchUp).
// Ce qui reste connu du serveur est accepté tel quel par lui (rejeu cherché avant tout contrôle).
//
// Déclenchement : la montée part peu après l'arrivée d'un message (voir bridge-up.ts) ; la descente
// est réveillée par un signal temps réel de l'organisation (voir bridge-signal.ts) pour lire tout
// de suite le canal concerné. Sans identifiant d'organisation, ou signal coupé, la descente reste
// au minuteur seul : jamais pire que sans signal.

export type BridgeDownState = {
  cycles: number
  fetched: number
  posted: number
  known: number
  skipped: number
  volume: number
  problem: string | null
}

export type BridgeUpState = {
  cycles: number
  sent: number
  done: number
  retried: number
  dropped: number
  // Messages du LAN écartés faute de signature
  skipped: number
  // Messages perdus par débordement de la file
  evicted: number
  volume: number
  queued: number
  problem: string | null
}

export type BridgeState = {
  // Interrupteur de l'utilisateur
  enabled: boolean
  // stopped : pas de relais de séance, pont coupé ou relais fermé ; active : le pont tourne ;
  // paused : Internet désactivé, le pont attend son retour
  phase: 'stopped' | 'active' | 'paused'
  down: BridgeDownState
  up: BridgeUpState
}

const ZERO_DOWN: BridgeDownState = { cycles: 0, fetched: 0, posted: 0, known: 0, skipped: 0, volume: 0, problem: null }
const ZERO_UP: BridgeUpState = {
  cycles: 0,
  sent: 0,
  done: 0,
  retried: 0,
  dropped: 0,
  skipped: 0,
  evicted: 0,
  volume: 0,
  queued: 0,
  problem: null,
}

// Messages rattrapés au plus par canal : l'historique initial de la descente
const CATCH_UP_PER_CHANNEL = 50

let state: BridgeState = { enabled: readBridgeEnabled(), phase: 'stopped', down: ZERO_DOWN, up: ZERO_UP }
const listeners = new Set<() => void>()

function set(next: Partial<BridgeState>) {
  state = { ...state, ...next }
  listeners.forEach((cb) => cb())
}

const patchDown = (patch: Partial<BridgeDownState>) => set({ down: { ...state.down, ...patch } })
const patchUp = (patch: Partial<BridgeUpState>) => set({ up: { ...state.up, ...patch } })

export const subscribeBridge = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
export const getBridge = () => state

// Refus du serveur qui se résorbent seuls : le parent n'est pas encore là ou la clé de l'auteur
// n'est pas encore enregistrée (NOT_FOUND), ou le serveur est momentanément indisponible.
// Tout autre refus (signature invalide, auteur hors du canal...) est définitif.
const RETRYABLE_CODES: readonly string[] = [
  ...MESSAGE.RETRYABLE_CODES,
  ERROR_CODES.UNAVAILABLE,
  ERROR_CODES.SERVER,
]

// Ce qui est en marche : tant que `channels` est posée, un relais de séance existe
let channels: (() => string[]) | null = null
// Identité de l'hôte : ses messages partent déjà par son moteur, le rattrapage les écarte
let hostId: string | null = null
// Organisation de l'hôte : le sujet du signal. Absente : pas de signal, minuteur seul.
let orgId: string | null = null
let down: BridgeDown | null = null
let up: BridgeUp | null = null
let offInternet: (() => void) | null = null
// Chaque run() ouvre une génération : un événement tardif d'un pont arrêté ne touche plus l'état
let token = 0

const phaseNow = (): BridgeState['phase'] => (isInternetEnabled() ? 'active' : 'paused')

function halt() {
  token += 1
  down?.stop()
  up?.stop()
  offInternet?.()
  down = null
  up = null
  offInternet = null
}

// Volume d'une lecture du serveur : les messages des pages reçues
const volumeOf = (outcomes: BridgeOutcome<BridgeCursor>[]) =>
  outcomes.reduce(
    (sum, o) => ('page' in o ? sum + o.page.items.reduce((n, env) => n + envelopeVolume(env), 0) : sum),
    0,
  )

// Envoi d'un lot au serveur : un verdict par message. Un lot refusé en bloc (session expirée...)
// fait échouer l'envoi entier, il sera repris plus tard.
async function sendUp(items: Envelope[]) {
  const res = await createRelayedMessagesAction(items.map(toRelayedInput))
  if (!('data' in res) || !res.data) throw new Error('error' in res ? res.error : 'Réponse vide')
  return toVerdicts(res.data, RETRYABLE_CODES)
}

function run() {
  halt()
  const wanted = channels
  if (!wanted || !state.enabled) {
    set({ phase: 'stopped' })
    return
  }
  const mine = token
  const alive = () => mine === token

  // Ids lus sur le serveur avant le rattrapage : inutile de les lui renvoyer. Libéré ensuite.
  let serverIds: Set<string> | null = new Set()
  let caughtUp = false

  // Une fois par démarrage du pont : l'instantané du relais, proposé à la montée
  const catchUp = async () => {
    const known: ReadonlySet<string> = serverIds ?? new Set<string>()
    serverIds = null
    try {
      const all = await tauriHostBridge.snapshot()
      if (!alive()) return
      up?.add(pickCatchUp(all, { hostUserId: hostId, known, perChannel: CATCH_UP_PER_CHANNEL }))
    } catch (e) {
      // Relais indisponible : rien à rattraper maintenant, les messages en direct continuent
      console.warn('Pont LAN (rattrapage) :', e)
    }
  }

  const onDown = (e: BridgeEvent) => {
    if (!alive()) return
    if (e.kind === 'fetch_failed' || e.kind === 'channel_failed' || e.kind === 'stopped') {
      console.warn('Pont LAN :', e)
    }
    switch (e.kind) {
      case 'cycle':
        patchDown({
          cycles: state.down.cycles + 1,
          fetched: state.down.fetched + e.fetched,
          posted: state.down.posted + e.posted,
          known: state.down.known + e.known,
          skipped: state.down.skipped + e.skipped,
          problem: null,
        })
        // Premier cycle réussi : la descente a lu l'historique récent du serveur, on sait ce
        // qu'il connaît déjà
        if (!caughtUp) {
          caughtUp = true
          void catchUp()
        }
        break
      case 'fetch_failed':
      case 'channel_failed':
        patchDown({ problem: e.reason || 'lecture impossible' })
        break
      case 'stopped':
        // Relais fermé : plus rien à alimenter ni à lire, ni dans un sens ni dans l'autre
        halt()
        set({ phase: 'stopped', down: { ...state.down, problem: 'Relais fermé' } })
        break
      case 'channel_parked':
        break
    }
  }

  const onUp = (e: BridgeUpEvent) => {
    if (!alive()) return
    if (e.kind === 'up_failed' || e.kind === 'up_dropped') console.warn('Pont LAN (montée) :', e)
    switch (e.kind) {
      case 'up_cycle':
        patchUp({
          cycles: state.up.cycles + 1,
          sent: state.up.sent + e.sent,
          done: state.up.done + e.done,
          retried: state.up.retried + e.retried,
          dropped: state.up.dropped + e.dropped,
          volume: state.up.volume + e.volume,
          queued: e.queued,
          problem: null,
        })
        break
      case 'up_skipped':
        patchUp({ skipped: state.up.skipped + 1 })
        break
      case 'up_overflow':
        patchUp({ evicted: state.up.evicted + e.evicted })
        break
      case 'up_failed':
        patchUp({ problem: e.reason || 'envoi impossible' })
        break
      case 'up_dropped':
        break
    }
  }

  // Signal de la descente : le sujet temps réel de l'organisation, sur l'instance Supabase partagée.
  // Le client Supabase est passé tel quel : il satisfait la forme minimale de SignalClient (ses
  // surcharges de `on` empêchent une affectation directe sans conversion).
  const self = hostId
  const signal =
    orgId && self
      ? createBridgeSignal({
          client: supabase as unknown as SignalClient,
          topic: bridgeTopic(orgId),
          event: BRIDGE_SIGNAL_EVENT,
          selfUserId: self,
          channels: wanted,
          internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
        })
      : undefined

  down = createBridgeDown<BridgeCursor>({
    channels: wanted,
    fetch: async (requests) => {
      const res = await getBridgeMessagesAction({
        channels: requests.map(({ channelId, cursor }) => ({ channelId, cursor })),
      })
      // Lot refusé en bloc (session expirée...) : la lecture entière échoue, nouvel essai plus tard
      if (!('data' in res) || !res.data) throw new Error('error' in res ? res.error : 'Réponse vide')
      const outcomes = toOutcomes(res.data, MESSAGE.ERRORS.NOT_MEMBER.code)
      if (alive()) {
        patchDown({ volume: state.down.volume + volumeOf(outcomes) })
        const ids = serverIds
        if (ids) {
          for (const o of outcomes) if ('page' in o) for (const env of o.page.items) ids.add(env.id)
        }
      }
      return outcomes
    },
    post: tauriHostRelayed.postRelayed,
    internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
    signal,
    onEvent: onDown,
  })

  // Source de la montée : les messages acceptés depuis le réseau local. Le relais n'y met ni
  // ceux de l'hôte (déjà envoyés par son moteur) ni ceux descendus du serveur : pas de boucle.
  up = createBridgeUp({
    subscribe: tauriHostBridge.onMessage,
    send: sendUp,
    internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
    onEvent: onUp,
  })

  // La phase suit l'interrupteur Internet (les moteurs, eux, se mettent en pause seuls)
  offInternet = subscribeInternet(() => {
    if (alive()) set({ phase: phaseNow() })
  })
  set({ phase: phaseNow(), down: ZERO_DOWN, up: ZERO_UP })
  down.start()
  up.start()
}

// `channelsFn` : relue à chaque cycle (les canaux de l'hôte). `hostUserId` : l'identité de l'hôte
// du relais. `organizationId` : l'organisation de l'hôte, le sujet du signal (absente : minuteur
// seul). Rend la fonction d'arrêt.
// Appelée à l'ouverture d'un relais de séance : le pont démarre sauf si l'utilisateur l'a coupé.
export function startBridge(channelsFn: () => string[], hostUserId: string, organizationId?: string): () => void {
  channels = channelsFn
  hostId = hostUserId
  orgId = organizationId ?? null
  run()
  return () => {
    // Un démarrage plus récent a repris la main : cet arrêt ne le concerne plus
    if (channels !== channelsFn) return
    channels = null
    hostId = null
    orgId = null
    run()
  }
}

// Interrupteur de l'utilisateur : coupe ou rallume le pont sans toucher au relais ni à Internet.
// Rallumé, il repart de zéro (curseurs, file de montée, compteurs) puis rattrape le relais.
export function setBridgeEnabled(enabled: boolean) {
  storeBridgeEnabled(enabled)
  set({ enabled })
  run()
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
  orgId,
  channelIds,
  children,
}: {
  userId: string
  // Organisation de l'hôte : le sujet du signal qui réveille la descente du pont. Absente : le
  // pont lit au minuteur seul.
  orgId?: string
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
    // L'identité de l'hôte : le pont n'a pas à remonter au serveur ses propres messages
    const stopBridge = startBridge(() => channelIdsRef.current, userId, orgId)
    detachRef.current = () => {
      detachTransport()
      stopBridge()
    }
  }, [engine, userId, orgId])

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
  // Organisation de la session : la même que celle des actions serveur (authAccess). Elle donne
  // le sujet du signal du pont ; une chaîne, donc stable tant qu'elle ne change pas.
  const orgId = user?.organization?.id;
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
          Le pont (serveur → relais) aussi : il lit les canaux de l'hôte, et un signal temps réel
          de son organisation le réveille quand un message arrive. */}
      <LocalHostProvider userId={presenceUser.id} orgId={orgId} channelIds={channelIds}>
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </LocalHostProvider>
    </ChatSyncProvider>
  );
}
```

## Tests

```ts
//packages/chat/tests/bridge-down.signal.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeDown,
  type BridgeOutcome,
  type BridgeRequest,
  type BridgeSignal,
} from '../src/bridge-down'
import type { Envelope } from '../src/types'

// Déclenchement de la descente par le signal : lecture ciblée, filet de sécurité, repli.
const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const INTERVAL = 10_000
const SAFETY = 45_000
const COALESCE = 500
const GAP = 3_000

// Le curseur du test est un entier
type Cursor = number
const page = (items: Envelope[], next: Cursor, more = false) => ({ items, next, more })

const ok = async (reqs: BridgeRequest<Cursor>[]): Promise<BridgeOutcome<Cursor>[]> =>
  reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) }))

function setup() {
  let enabled = true
  const listeners = new Set<() => void>()
  const requests: BridgeRequest<Cursor>[][] = []
  const unsubscribed = vi.fn()
  let onWake: (channelId: string) => void = () => {}
  let onConnection: (connected: boolean) => void = () => {}

  // Comportement par défaut : canaux vides. Remplaçable par test.
  const behavior = { fetch: ok }

  const signal: BridgeSignal = {
    subscribe: (wake, connection) => {
      onWake = wake
      onConnection = connection
      return unsubscribed
    },
  }

  const bridge = createBridgeDown<Cursor>({
    channels: () => [C1, C2],
    fetch: (reqs) => {
      requests.push(reqs)
      return behavior.fetch(reqs)
    },
    post: async () => true,
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
    signal,
    interval: INTERVAL,
    maxInterval: 60_000,
    safety: SAFETY,
    coalesce: COALESCE,
    gap: GAP,
  })

  return {
    bridge,
    behavior,
    requests,
    unsubscribed,
    wake: (channelId: string) => onWake(channelId),
    connect: (on: boolean) => onConnection(on),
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

// Premier cycle complet, puis connexion du signal (cycle complet immédiat) : 2 lectures
async function ready(t: ReturnType<typeof setup>) {
  t.bridge.start()
  await tick()
  t.connect(true)
  await tick()
  expect(t.requests).toHaveLength(2)
}

describe('descente du pont : signal', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('signal connecté : lecture complète immédiate, puis filet de sécurité espacé de safety', async () => {
    const t = setup()
    await ready(t)

    await tick(INTERVAL)
    expect(t.requests).toHaveLength(2) // plus au rythme de l'intervalle
    await tick(SAFETY - INTERVAL - 1)
    expect(t.requests).toHaveLength(2)
    await tick(1)
    expect(t.requests).toHaveLength(3)
    t.bridge.stop()
  })

  it('signal reçu : seul le canal concerné est relu, après coalesce, avec son curseur', async () => {
    const t = setup()
    await ready(t)

    t.wake(C1)
    await tick(COALESCE - 1)
    expect(t.requests).toHaveLength(2)
    await tick(1)
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2]).toEqual([{ channelId: C1, cursor: 1 }])
    t.bridge.stop()
  })

  it('une rafale de signaux est regroupée en une lecture, sans repousser la fenêtre', async () => {
    const t = setup()
    await ready(t)

    t.wake(C1)
    await tick(200)
    t.wake(C2)
    t.wake(C1)
    await tick(COALESCE - 200) // 500 ms depuis le premier signal
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2]).toEqual([
      { channelId: C1, cursor: 1 },
      { channelId: C2, cursor: 1 },
    ])
    t.bridge.stop()
  })

  it('deux lectures ciblées sont espacées d’au moins gap', async () => {
    const t = setup()
    await ready(t)

    t.wake(C1)
    await tick(COALESCE)
    expect(t.requests).toHaveLength(3)

    t.wake(C1)
    await tick(GAP - 1)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('un signal reçu pendant une lecture en vol n’est pas perdu : relu juste après', async () => {
    const t = setup()
    await ready(t)

    let release!: (outcomes: BridgeOutcome<Cursor>[]) => void
    t.behavior.fetch = () => new Promise((resolve) => (release = resolve))
    t.wake(C1)
    await tick(COALESCE)
    expect(t.requests).toHaveLength(3) // en vol

    t.wake(C1) // arrive pendant la lecture
    t.behavior.fetch = ok
    release([{ channelId: C1, page: page([], 2) }])
    await tick()
    expect(t.requests).toHaveLength(3)

    await tick(GAP - 1)
    expect(t.requests).toHaveLength(3)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    expect(t.requests[3]).toEqual([{ channelId: C1, cursor: 2 }])
    t.bridge.stop()
  })

  it('signal coupé : retour au rythme normal ; reconnecté : lecture complète immédiate', async () => {
    const t = setup()
    await ready(t)

    t.connect(false)
    await tick(INTERVAL - 1)
    expect(t.requests).toHaveLength(2)
    await tick(1)
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2].map((r) => r.channelId)).toEqual([C1, C2])

    t.connect(true)
    await tick()
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('un signal avant le premier cycle complet ne provoque aucune lecture en plus', async () => {
    const t = setup()
    t.bridge.start()
    t.wake(C1)
    await tick()
    expect(t.requests).toHaveLength(1)
    expect(t.requests[0].map((r) => r.channelId)).toEqual([C1, C2]) // le cycle complet, pas un ciblé

    await tick(COALESCE * 2)
    expect(t.requests).toHaveLength(1)
    t.bridge.stop()
  })

  it('un canal écarté ou inconnu de l’hôte : signal ignoré', async () => {
    const t = setup()
    t.behavior.fetch = async (reqs) =>
      reqs.map((r) =>
        r.channelId === C1 ? { channelId: C1, error: 'not_member' } : { channelId: C2, page: page([], 1) },
      )
    await ready(t)

    t.wake(C1) // écarté par le serveur
    t.wake('inconnu') // pas à l'hôte
    await tick(COALESCE * 4)
    expect(t.requests).toHaveLength(2)
    t.bridge.stop()
  })

  it('après une erreur serveur, le délai croissant l’emporte sur un signal arrivé pendant la lecture', async () => {
    const t = setup()
    await ready(t)

    let fail!: (e: Error) => void
    t.behavior.fetch = () => new Promise((_, reject) => (fail = reject))
    t.wake(C1)
    await tick(COALESCE)
    expect(t.requests).toHaveLength(3) // en vol

    t.wake(C1) // arrive pendant la lecture
    t.behavior.fetch = ok
    fail(new Error('hors ligne')) // recul : 20 000 ms
    await tick()

    await tick(19_999)
    expect(t.requests).toHaveLength(3) // aucune lecture ciblée pendant le recul
    await tick(1)
    expect(t.requests).toHaveLength(4)
    expect(t.requests[3].map((r) => r.channelId)).toEqual([C1, C2]) // reprise complète
    t.bridge.stop()
  })

  it('Internet coupé : un signal ne lit rien ; rétabli : lecture complète immédiate', async () => {
    const t = setup()
    await ready(t)

    t.setInternet(false)
    t.wake(C1)
    await tick(COALESCE * 10)
    expect(t.requests).toHaveLength(2)

    t.setInternet(true)
    await tick()
    expect(t.requests).toHaveLength(3)
    expect(t.requests[2].map((r) => r.channelId)).toEqual([C1, C2])
    t.bridge.stop()
  })

  it('stop : le signal est désabonné', async () => {
    const t = setup()
    t.bridge.start()
    await tick()
    t.bridge.stop()
    expect(t.unsubscribed).toHaveBeenCalledTimes(1)
  })
})
```

```ts
//apps/chat/src/lan/__tests__/bridge-signal.test.ts
import { describe, expect, it } from 'vitest'
import { createBridgeSignal, type SignalChannel, type SignalClient } from '../bridge-signal'

const SELF = 'hote-1'
const OTHER = 'autre-1'
const C1 = 'canal-1'
const C2 = 'canal-2'
const TOPIC = 'bridge:org-1'
const EVENT = 'wake'

type FakeChannel = SignalChannel & {
  topic: string
  emit: (payload: unknown) => void
  status: (status: string) => void
}

// Client temps réel simulé : garde les canaux ouverts et fermés, et laisse le test pousser un
// message ou un statut sur un canal
function fakeClient() {
  const opened: FakeChannel[] = []
  const removed: FakeChannel[] = []
  const client: SignalClient = {
    channel: (topic) => {
      let handler: ((message: { payload?: unknown }) => void) | null = null
      let statusCallback: ((status: string) => void) | null = null
      const channel: FakeChannel = {
        topic,
        on(_type, filter, callback) {
          if (filter.event === EVENT) handler = callback
          return channel
        },
        subscribe(callback) {
          statusCallback = callback
          return channel
        },
        emit: (payload) => handler?.({ payload }),
        status: (status) => statusCallback?.(status),
      }
      opened.push(channel)
      return channel
    },
    removeChannel: async (channel) => {
      removed.push(channel as FakeChannel)
    },
  }
  return { client, opened, removed }
}

function setup(startEnabled = true) {
  const { client, opened, removed } = fakeClient()
  let enabled = startEnabled
  const listeners = new Set<() => void>()
  let hostChannels = [C1]
  const wakes: string[] = []
  const connections: boolean[] = []

  const signal = createBridgeSignal({
    client,
    topic: TOPIC,
    event: EVENT,
    selfUserId: SELF,
    channels: () => hostChannels,
    internet: {
      enabled: () => enabled,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
    },
  })
  const unsubscribe = signal.subscribe(
    (channelId) => wakes.push(channelId),
    (connected) => connections.push(connected),
  )

  return {
    opened,
    removed,
    wakes,
    connections,
    unsubscribe,
    setChannels: (ids: string[]) => {
      hostChannels = ids
    },
    setInternet: (on: boolean) => {
      enabled = on
      listeners.forEach((cb) => cb())
    },
  }
}

describe('pont : signal temps réel de l’hôte', () => {
  it('rejoint le sujet de l’organisation et signale la liaison selon le statut', () => {
    const t = setup()
    expect(t.opened).toHaveLength(1)
    expect(t.opened[0]!.topic).toBe(TOPIC)

    t.opened[0]!.status('SUBSCRIBED')
    t.opened[0]!.status('CHANNEL_ERROR')
    t.opened[0]!.status('SUBSCRIBED')
    t.opened[0]!.status('TIMED_OUT')
    t.opened[0]!.status('CLOSED')
    expect(t.connections).toEqual([true, false, true, false, false])
  })

  it('un message d’un autre utilisateur dans un canal de l’hôte réveille ce canal', () => {
    const t = setup()
    t.opened[0]!.emit({ channelId: C1, by: OTHER })
    expect(t.wakes).toEqual([C1])
  })

  it('ignore ses propres envois (anti-écho)', () => {
    const t = setup()
    t.opened[0]!.emit({ channelId: C1, by: SELF })
    expect(t.wakes).toEqual([])
  })

  it('ignore un canal qui n’est pas à l’hôte, en suivant la liste courante', () => {
    const t = setup()
    t.opened[0]!.emit({ channelId: C2, by: OTHER })
    expect(t.wakes).toEqual([])

    t.setChannels([C1, C2])
    t.opened[0]!.emit({ channelId: C2, by: OTHER })
    expect(t.wakes).toEqual([C2])
  })

  it('ignore une charge mal formée', () => {
    const t = setup()
    const channel = t.opened[0]!
    channel.emit(undefined)
    channel.emit(null)
    channel.emit('wake')
    channel.emit({})
    channel.emit({ channelId: 5, by: OTHER })
    channel.emit({ channelId: C1 })
    expect(t.wakes).toEqual([])
  })

  it('Internet coupé : ferme le canal et signale la perte ; rétabli : en rouvre un', () => {
    const t = setup()
    const first = t.opened[0]!
    first.status('SUBSCRIBED')

    t.setInternet(false)
    expect(t.removed).toEqual([first])
    expect(t.connections.at(-1)).toBe(false)
    first.emit({ channelId: C1, by: OTHER }) // un canal fermé ne réveille plus rien
    expect(t.wakes).toEqual([])

    t.setInternet(true)
    expect(t.opened).toHaveLength(2)
    t.opened[1]!.emit({ channelId: C1, by: OTHER })
    expect(t.wakes).toEqual([C1])
  })

  it('Internet coupé au départ : rien n’est ouvert avant son retour', () => {
    const t = setup(false)
    expect(t.opened).toHaveLength(0)

    t.setInternet(true)
    expect(t.opened).toHaveLength(1)
  })

  it('un retour d’Internet répété n’ouvre pas deux canaux', () => {
    const t = setup()
    t.setInternet(true)
    t.setInternet(true)
    expect(t.opened).toHaveLength(1)
  })

  it('désabonnement : ferme le canal, plus de réveil, de statut ni de réouverture', () => {
    const t = setup()
    const channel = t.opened[0]!
    t.unsubscribe()
    expect(t.removed).toEqual([channel])

    channel.emit({ channelId: C1, by: OTHER })
    channel.status('CLOSED') // la fermeture elle-même renvoie un statut : ignoré
    expect(t.wakes).toEqual([])
    expect(t.connections).toEqual([])

    t.setInternet(false)
    t.setInternet(true)
    expect(t.opened).toHaveLength(1)
  })
})
```

```ts
//apps/web/src/services/message/__tests__/message-signal.unit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClient, after } = vi.hoisted(() => ({
  createClient: vi.fn(),
  after: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@supabase/supabase-js', () => ({ createClient }))
vi.mock('next/server', () => ({ after }))

import { signalBridge } from '../signal'
import { BRIDGE_SIGNAL_TIMEOUT } from '../constants'

const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'

// Travaux différés par after(), exécutés à la demande du test
let tasks: Array<() => Promise<unknown>> = []
const runTasks = () => Promise.all(tasks.map((task) => task()))

const httpSend = vi.fn()
const channel = vi.fn()
const removeChannel = vi.fn()

beforeEach(() => {
  tasks = []
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://supabase.test')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key')
  after.mockReset()
  after.mockImplementation((task: () => Promise<unknown>) => {
    tasks.push(task)
  })
  httpSend.mockReset().mockResolvedValue({ success: true })
  channel.mockReset().mockReturnValue({ httpSend })
  removeChannel.mockReset().mockResolvedValue('ok')
  createClient.mockReset().mockReturnValue({ channel, removeChannel })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('signal du pont (serveur)', () => {
  it('une émission par canal distinct, sur le sujet de l’organisation, puis fermeture', async () => {
    signalBridge({ orgId: ORG, by: H, channelIds: [CH, CH, CH2] })
    expect(httpSend).not.toHaveBeenCalled() // différé : rien ne part avant after()

    await runTasks()
    expect(createClient).toHaveBeenCalledWith('http://supabase.test', 'service-key', {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    expect(channel).toHaveBeenCalledWith(`bridge:${ORG}`)
    expect(httpSend).toHaveBeenCalledTimes(2)
    expect(httpSend).toHaveBeenCalledWith('wake', { channelId: CH, by: H }, { timeout: BRIDGE_SIGNAL_TIMEOUT })
    expect(httpSend).toHaveBeenCalledWith('wake', { channelId: CH2, by: H }, { timeout: BRIDGE_SIGNAL_TIMEOUT })
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })

  it('aucun canal : rien n’est planifié', () => {
    signalBridge({ orgId: ORG, by: H, channelIds: [] })
    expect(after).not.toHaveBeenCalled()
  })

  it('l’échec d’un canal n’empêche ni les autres ni la fermeture, et ne rejette jamais', async () => {
    httpSend.mockRejectedValueOnce(new Error('fetch failed'))
    signalBridge({ orgId: ORG, by: H, channelIds: [CH, CH2] })

    await expect(runTasks()).resolves.toBeDefined()
    expect(httpSend).toHaveBeenCalledTimes(2)
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })

  it('une fermeture qui échoue est ignorée', async () => {
    removeChannel.mockRejectedValueOnce(new Error('boom'))
    signalBridge({ orgId: ORG, by: H, channelIds: [CH] })
    await expect(runTasks()).resolves.toBeDefined()
  })

  it('hors requête (after indisponible) : ignoré, sans exception', () => {
    after.mockImplementation(() => {
      throw new Error('after was called outside a request scope')
    })
    expect(() => signalBridge({ orgId: ORG, by: H, channelIds: [CH] })).not.toThrow()
    expect(httpSend).not.toHaveBeenCalled()
  })

  it('clés d’environnement absentes : rien n’est émis', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    signalBridge({ orgId: ORG, by: H, channelIds: [CH] })
    await runTasks()
    expect(createClient).not.toHaveBeenCalled()
    expect(httpSend).not.toHaveBeenCalled()
  })
})
```

```ts
//apps/web/src/services/message/__tests__/message-signal.actions.unit.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authAccess, signalBridge, createMessage, createRelayedMessage } = vi.hoisted(() => ({
  authAccess: vi.fn(),
  signalBridge: vi.fn(),
  createMessage: vi.fn(),
  createRelayedMessage: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/services/auth', () => ({ authAccess }))
vi.mock('../signal', () => ({ signalBridge }))
vi.mock('../database', () => ({
  createMessage,
  createRelayedMessage,
  removeMessage: vi.fn(),
  updateMessage: vi.fn(),
}))

import { createMessageAction } from '../actions/message.mutations'
import { createRelayedMessagesAction } from '../actions/message.relayed'

// Ids : H est l'envoyeur (la session), A l'auteur d'origine d'un message relayé
const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'
const mid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
// 64 octets : la forme exigée de la signature (la vérification est dans database, simulée ici)
const SIG = Buffer.alloc(64).toString('base64')

const relayed = (id: string, channelId: string) => ({
  id,
  channelId,
  authorId: A,
  content: `message ${id}`,
  parentId: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  signature: SIG,
})

beforeEach(() => {
  authAccess.mockReset().mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
  signalBridge.mockReset()
  createMessage.mockReset()
  createRelayedMessage.mockReset()
})

describe('signal du pont : createMessageAction', () => {
  const input = { id: mid(1), channelId: CH, content: 'salut' }

  it('message créé : un signal pour son canal, avec l’envoyeur de la session', async () => {
    createMessage.mockResolvedValue({ id: input.id, created: true, createdAt: new Date() })
    await createMessageAction(input)
    expect(signalBridge).toHaveBeenCalledTimes(1)
    expect(signalBridge).toHaveBeenCalledWith({ orgId: ORG, by: H, channelIds: [CH] })
  })

  it('rejeu (created: false) : aucun signal', async () => {
    createMessage.mockResolvedValue({ id: input.id, created: false, createdAt: new Date() })
    await createMessageAction(input)
    expect(signalBridge).not.toHaveBeenCalled()
  })

  it('refus : aucun signal', async () => {
    createMessage.mockRejectedValue(new Error('refusé'))
    await createMessageAction(input)
    expect(signalBridge).not.toHaveBeenCalled()
  })
})

describe('signal du pont : createRelayedMessagesAction', () => {
  it('un seul signal, pour les canaux distincts où un message a été créé', async () => {
    createRelayedMessage.mockImplementation(async (m: { id: string }) => ({
      id: m.id,
      created: m.id !== mid(3), // le 3e est un rejeu
      createdAt: new Date(),
    }))
    await createRelayedMessagesAction([
      relayed(mid(1), CH),
      relayed(mid(2), CH),
      relayed(mid(3), CH2), // rejeu seul dans CH2
    ])
    expect(signalBridge).toHaveBeenCalledTimes(1)
    expect(signalBridge).toHaveBeenCalledWith({ orgId: ORG, by: H, channelIds: [CH] })
  })

  it('un canal où un message est créé après un rejeu est signalé', async () => {
    createRelayedMessage.mockImplementation(async (m: { id: string }) => ({
      id: m.id,
      created: m.id !== mid(1),
      createdAt: new Date(),
    }))
    await createRelayedMessagesAction([relayed(mid(1), CH2), relayed(mid(2), CH2), relayed(mid(3), CH)])
    expect(signalBridge).toHaveBeenCalledTimes(1)
    const { channelIds } = signalBridge.mock.calls[0]![0] as { channelIds: string[] }
    expect([...channelIds].sort()).toEqual([CH, CH2].sort())
  })

  it('que des rejeux ou des refus : aucun signal', async () => {
    createRelayedMessage.mockImplementation(async (m: { id: string }) => {
      if (m.id === mid(2)) throw new Error('refusé')
      return { id: m.id, created: false, createdAt: new Date() }
    })
    await createRelayedMessagesAction([relayed(mid(1), CH), relayed(mid(2), CH)])
    expect(signalBridge).not.toHaveBeenCalled()
  })

  it('lot refusé en bloc (pas un tableau trop grand, non authentifié) : aucun signal', async () => {
    authAccess.mockResolvedValueOnce({ error: 'non autorisé', code: 'UNAUTHORIZED' })
    await createRelayedMessagesAction([relayed(mid(1), CH)])
    expect(signalBridge).not.toHaveBeenCalled()
    expect(createRelayedMessage).not.toHaveBeenCalled()
  })
})
```

## Mutations

```md
<!-- apps/chat/src/lan/MUTATIONS.md -->
# Catalogue des tests par mutation (`apps/chat/src/lan`)

Ce document recense les mutations (casses volontaires) permettant de vérifier que chaque garde-fou de la découverte LAN (`discovery-controller.ts`) fait bien échouer un test précis.

> **Règle :** appliquer **une seule** mutation à la fois, lancer la commande associée (qui **doit échouer** avec un code de sortie non nul), puis annuler immédiatement la modification avant de passer à la suivante.

> Les sections 2 à 8 couvrent le pont LAN (descente, montée, signal) : leurs fichiers sont hors de ce dossier (sauf `bridge-map.ts` et `bridge-signal.ts`), les chemins sont donnés en entier.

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
| B5 | `packages/chat/src/bridge-down.ts` | Dans `read`, branche cycle complet (`if (full)`), remplacer `chain < maxChain` par `true` | `page pleine : relit tout de suite, dans la limite de maxChain` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B6 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `failures += 1` | `échec de lecture : recul, puis reprise au rythme normal` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B7 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `if (!internet.enabled()) return` | `Internet coupé : aucune lecture ; rétabli : lecture immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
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

---

## 5. `packages/chat/src/bridge-up.ts` (Pont — montée : déclenchement par l'arrivée)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| G1 | `packages/chat/src/bridge-up.ts` | Dans `announce`, remplacer `Date.now() + gather < due` par `false` (un minuteur déjà armé n'est jamais avancé) | `avance un minuteur d'intervalle plus lointain` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G2 | `packages/chat/src/bridge-up.ts` | Dans `announce`, remplacer `timer === undefined \|\| Date.now() + gather < due` par `true` (la fenêtre est repoussée à chaque arrivée) | `la fenêtre n'est pas repoussée par un trafic continu`, `ne recule pas un minuteur déjà plus proche que gather` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G3 | `packages/chat/src/bridge-up.ts` | Dans `announce`, retirer `failures > 0 \|\|` (une arrivée raccourcit le recul après échec) | `le délai croissant après échec reste prioritaire sur le groupage` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G4 | `packages/chat/src/bridge-up.ts` | Dans `flush`, remplacer le dernier `return fresh ? gather : interval` par `return gather` | `un message à réessayer (retry) ne boucle pas au rythme du groupage` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G5 | `packages/chat/src/bridge-up.ts` | Dans `flush`, retirer `fresh = false` posé juste après le calcul de `items` (le marqueur ne se remet jamais à zéro) | `un message à réessayer (retry) ne boucle pas au rythme du groupage` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |

---

## 6. `packages/chat/src/bridge-down.ts` (Pont — descente : signal)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| W1 | `packages/chat/src/bridge-down.ts` | Dans `read`, branche cycle complet, remplacer `(connected ? safety : interval)` par `interval` | `signal connecté : lecture complète immédiate, puis filet de sécurité espacé de safety` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W2 | `packages/chat/src/bridge-down.ts` | Dans `read`, branche lecture ciblée, remplacer `targeted.filter((id) => !parked.has(id))` par `channels().filter((id) => !parked.has(id))` | `signal reçu : seul le canal concerné est relu, après coalesce, avec son curseur` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W3 | `packages/chat/src/bridge-down.ts` | Dans `wake`, remplacer `if (woken.size === 0) wakeSince = Date.now()` par `wakeSince = Date.now()` (la fenêtre est repoussée) | `une rafale de signaux est regroupée en une lecture, sans repousser la fenêtre` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W4 | `packages/chat/src/bridge-down.ts` | Dans `plan`, remplacer `Math.max(wakeSince + coalesce, lastWake + gap)` par `wakeSince + coalesce` | `deux lectures ciblées sont espacées d'au moins gap`, `un signal reçu pendant une lecture en vol n'est pas perdu : relu juste après` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W5 | `packages/chat/src/bridge-down.ts` | Dans `plan`, remplacer `woken.size > 0 && failures === 0` par `woken.size > 0` | `après une erreur serveur, le délai croissant l'emporte sur un signal arrivé pendant la lecture` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W6 | `packages/chat/src/bridge-down.ts` | Dans `connection`, retirer `fullDue = Date.now()` de la branche connexion | `signal connecté : lecture complète immédiate, puis filet de sécurité espacé de safety` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W7 | `packages/chat/src/bridge-down.ts` | Dans `connection`, retirer `fullDue = Math.min(fullDue, Date.now() + interval)` de la branche perte | `signal coupé : retour au rythme normal ; reconnecté : lecture complète immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W8 | `packages/chat/src/bridge-down.ts` | Dans `wake`, retirer `\|\| !channels().includes(channelId)` | `un canal écarté ou inconnu de l'hôte : signal ignoré` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W9 | `packages/chat/src/bridge-down.ts` | Dans `stop`, retirer `unsubscribeSignal?.()` | `stop : le signal est désabonné` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |

---

## 7. `bridge-signal.ts` (Pont — descente : souscription temps réel de l'hôte)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| K1 | `bridge-signal.ts` | Remplacer `by === selfUserId \|\| ` par rien dans le filtre du message (plus d'anti-écho) | `ignore ses propres envois (anti-écho)` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K2 | `bridge-signal.ts` | Retirer `\|\| !channels().includes(channelId)` du filtre du message | `ignore un canal qui n'est pas à l'hôte, en suivant la liste courante` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K3 | `bridge-signal.ts` | Dans l'écouteur d'Internet, retirer `close()` de la branche « coupé » | `Internet coupé : ferme le canal et signale la perte ; rétabli : en rouvre un` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K4 | `bridge-signal.ts` | Dans le callback de `subscribe(status)`, retirer `if (current !== channel) return` | `désabonnement : ferme le canal, plus de réveil, de statut ni de réouverture` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K5 | `bridge-signal.ts` | Dans `open`, retirer `current \|\| ` de la garde (un retour d'Internet répété ouvre un second canal) | `un retour d'Internet répété n'ouvre pas deux canaux` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |

---

## 8. `apps/web/src/services/message` (Pont — signal : serveur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| E1 | `signal.ts` | Dans `signalBridge`, remplacer `[...new Set(input.channelIds)]` par `[...input.channelIds]` | `une émission par canal distinct, sur le sujet de l'organisation, puis fermeture` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E2 | `signal.ts` | Dans `emit`, retirer `await client.removeChannel(channel)` | `une émission par canal distinct, sur le sujet de l'organisation, puis fermeture` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E3 | `signal.ts` | Dans `signalBridge`, retirer le `try / catch` autour de `after(task)` | `hors requête (after indisponible) : ignoré, sans exception` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E4 | `signal.ts` | Dans `emit`, remplacer `Promise.allSettled(` par `Promise.all(` | `l'échec d'un canal n'empêche ni les autres ni la fermeture, et ne rejette jamais` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E5 | `actions/message.mutations.ts` | Dans `createMessageAction`, remplacer `if (message.created)` par `if (true)` | `rejeu (created: false) : aucun signal` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.actions.unit.test.ts` |
| E6 | `actions/message.relayed.ts` | Dans `createRelayedMessagesAction`, retirer `if (data.created)` (tout canal est signalé, rejeu compris) | `un seul signal, pour les canaux distincts où un message a été créé`, `que des rejeux ou des refus : aucun signal` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.actions.unit.test.ts` |
```

## Commandes à lancer

Depuis la racine, dans cet ordre :

```bash
cd packages/chat && bun x vitest run tests/bridge-down.test.ts tests/bridge-down.signal.test.ts tests/bridge-up.test.ts tests/bridge-up.add.test.ts tests/bridge-up.gather.test.ts
cd ../../ && bun x vitest run apps/chat/src/lan/__tests__
cd apps/web && bun x vitest run src/services/message/__tests__
```

Si un test échoue, envoie-moi la sortie : je corrige le test ou le code selon le cas.

**Limite connue.** Je n'ai pas pu vérifier les mutations W4 et W5 en réel. Elles reposent sur la chronologie exacte des tests « gap » et « erreur serveur ». Si l'une ne fait pas échouer le test annoncé, dis-le-moi et j'ajuste la ligne du catalogue.

Une fois ces trois commandes au vert, il restera à vérifier à la main un échange réel entre deux LAN (latence attendue ~3 à 4 s), puisque je ne peux pas le faire d'ici.