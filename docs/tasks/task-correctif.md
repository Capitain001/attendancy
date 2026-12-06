**Verdict : l'analyse est correcte, et c'est un défaut de ma livraison du lot 2.**

La branche de perte de signal de `connection()` que je t'ai livrée n'avait pas de garde sur `failures` :

```ts
fullDue = Math.min(fullDue, Date.now() + interval)
```

Pendant un recul (`failures > 0`), `fullDue` vaut `t + delay` avec `delay = interval × 2^failures`. La ligne ci-dessus le ramène à `t + 10 s`. Le recul est donc raccourci par un simple événement de statut Realtime.

Deux points rendent le défaut un peu pire que décrit :

- **Corrélation des pannes.** Une panne réseau fait échouer la lecture et coupe aussi Realtime. Le recul est donc neutralisé dans le cas même où il sert.
- **Répétition des événements.** Realtime tente de se reconnecter seul et émet `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` à chaque tentative. Chacun rappelle `connection(false)`, donc le plancher à `interval` est ré-appliqué tout au long de la panne. Le recul exponentiel (20 s, 40 s, 60 s) est plafonné de fait à 10 s.

Ce n'est pas une régression de sécurité : aucun message n'est perdu et la lecture par curseur reste correcte. En revanche c'est pire que le comportement d'avant le signal, où le recul croissant s'appliquait. Il contredit aussi l'invariant que j'avais écrit dans l'en-tête : « le délai croissant après échec reste toujours prioritaire : aucun signal ne le contourne ».

Les autres branches sont saines :

- `connection(true)` est déjà gardée par `failures === 0`.
- `wake()` ignore tout signal si `failures > 0`.
- `plan()` n'arme pas de lecture ciblée pendant un recul.
- Le retour d'Internet remet volontairement `failures` à 0.

Mon test « signal coupé : retour au rythme normal » ne couvrait que le cas sans échec, d'où l'absence de détection. Voici le correctif, un test dédié et la mise à jour du catalogue.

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
// - Le délai croissant après échec reste toujours prioritaire : aucun signal ne le contourne, ni
//   un signal reçu, ni la connexion ou la perte du signal (une panne réseau coupe souvent le temps
//   réel aussi, et il le signale à chaque tentative de reconnexion).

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
    } else if (failures === 0) {
      // Plus de signal : retour au rythme normal. Pendant un recul après échec, on ne touche à
      // rien : `fullDue` est déjà l'échéance du recul, la ramener à `interval` l'écourterait (le
      // temps réel signale sa perte à chaque tentative de reconnexion, donc le recul serait
      // plafonné à `interval` tout au long d'une panne).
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

Le test est dans un nouveau fichier, pour ne pas toucher à `bridge-down.signal.test.ts` :

```ts
//packages/chat/tests/bridge-down.backoff.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeDown,
  type BridgeOutcome,
  type BridgeRequest,
  type BridgeSignal,
} from '../src/bridge-down'
import type { Envelope } from '../src/types'

// Le délai croissant après échec reste prioritaire sur le signal temps réel : sa perte (signalée à
// chaque tentative de reconnexion pendant une panne) ne doit pas ramener la reprise à `interval`.
const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const INTERVAL = 10_000
const SAFETY = 45_000
const COALESCE = 500
const GAP = 3_000

// Le curseur du test est un entier
type Cursor = number
const page = (items: Envelope[], next: Cursor) => ({ items, next, more: false })

const ok = async (reqs: BridgeRequest<Cursor>[]): Promise<BridgeOutcome<Cursor>[]> =>
  reqs.map((r) => ({ channelId: r.channelId, page: page([], 1) }))
const offline = async (): Promise<BridgeOutcome<Cursor>[]> => {
  throw new Error('hors ligne')
}

function setup() {
  const requests: BridgeRequest<Cursor>[][] = []
  let onWake: (channelId: string) => void = () => {}
  let onConnection: (connected: boolean) => void = () => {}

  // Comportement par défaut : canaux vides. Remplaçable par test.
  const behavior = { fetch: ok }

  const signal: BridgeSignal = {
    subscribe: (wake, connection) => {
      onWake = wake
      onConnection = connection
      return () => {}
    },
  }

  const bridge = createBridgeDown<Cursor>({
    channels: () => [C1, C2],
    fetch: (reqs) => {
      requests.push(reqs)
      return behavior.fetch(reqs)
    },
    post: async () => true,
    internet: { enabled: () => true, subscribe: () => () => {} },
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
    wake: (channelId: string) => onWake(channelId),
    connect: (on: boolean) => onConnection(on),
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

// Premier cycle complet, connexion du signal (cycle complet immédiat), puis une lecture ciblée qui
// échoue : recul de 20 000 ms. 3 lectures au total, le signal est connecté.
async function failing(t: ReturnType<typeof setup>) {
  t.bridge.start()
  await tick()
  t.connect(true)
  await tick()
  expect(t.requests).toHaveLength(2)

  t.behavior.fetch = offline
  t.wake(C1)
  await tick(COALESCE)
  expect(t.requests).toHaveLength(3)
}

describe('descente du pont : recul après échec et perte du signal', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('la perte du signal pendant un recul ne raccourcit pas le délai croissant', async () => {
    const t = setup()
    await failing(t)

    t.connect(false)
    await tick(19_999)
    expect(t.requests).toHaveLength(3) // pas de reprise à interval (10 000)
    await tick(1)
    expect(t.requests).toHaveLength(4)
    t.bridge.stop()
  })

  it('des pertes de signal répétées pendant la panne ne plafonnent pas le recul', async () => {
    const t = setup()
    await failing(t)

    // Realtime retente et signale sa perte à chaque tentative
    t.connect(false)
    await tick(5_000)
    t.connect(false)
    await tick(5_000)
    t.connect(false)
    await tick(9_999)
    expect(t.requests).toHaveLength(3) // 19 999 ms écoulées depuis l'échec
    await tick(1)
    expect(t.requests).toHaveLength(4) // reprise à 20 000, toujours en échec : recul de 40 000

    t.connect(false)
    await tick(39_999)
    expect(t.requests).toHaveLength(4)
    await tick(1)
    expect(t.requests).toHaveLength(5)
    t.bridge.stop()
  })

  it('après la reprise, la perte du signal ramène de nouveau au rythme normal', async () => {
    const t = setup()
    await failing(t)

    t.behavior.fetch = ok
    await tick(20_000) // reprise réussie : failures remis à zéro, signal encore marqué connecté
    expect(t.requests).toHaveLength(4)

    t.connect(false)
    await tick(INTERVAL - 1)
    expect(t.requests).toHaveLength(4)
    await tick(1)
    expect(t.requests).toHaveLength(5)
    t.bridge.stop()
  })
})
```

Dans le 3e test, la reprise réussie à `T+20 s` remet `fullDue` à `T+20 s + 45 s`, car le signal est encore marqué connecté. `connect(false)` le ramène ensuite à `interval`.

Le catalogue est complet. W7 est reformulé, et W10 est ajouté pour le nouveau test :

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
| W7 | `packages/chat/src/bridge-down.ts` | Dans `connection`, retirer la ligne `fullDue = Math.min(fullDue, Date.now() + interval)` de la branche perte (le bloc `else if (failures === 0)` devient vide) | `signal coupé : retour au rythme normal ; reconnecté : lecture complète immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W8 | `packages/chat/src/bridge-down.ts` | Dans `wake`, retirer `\|\| !channels().includes(channelId)` | `un canal écarté ou inconnu de l'hôte : signal ignoré` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W9 | `packages/chat/src/bridge-down.ts` | Dans `stop`, retirer `unsubscribeSignal?.()` | `stop : le signal est désabonné` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W10 | `packages/chat/src/bridge-down.ts` | Dans `connection`, remplacer `} else if (failures === 0) {` par `} else {` (la perte du signal écourte le recul après échec) | `la perte du signal pendant un recul ne raccourcit pas le délai croissant`, `des pertes de signal répétées pendant la panne ne plafonnent pas le recul` | `cd packages/chat && bun x vitest run tests/bridge-down.backoff.test.ts` |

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

Commande de validation, sans exécuter les mutations :

```bash
cd packages/chat && bun x vitest run tests/bridge-down.test.ts tests/bridge-down.signal.test.ts tests/bridge-down.backoff.test.ts
```

Quand les trois fichiers passent, exécute W10 pour confirmer que le nouveau test attrape bien le défaut.

Avant de remplacer `bridge-down.ts` par la version ci-dessus, vérifie que l'IA locale n'a pas déjà corrigé le même endroit.