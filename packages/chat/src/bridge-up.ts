//packages/chat/src/bridge-up.ts
import type { Envelope } from './types'
import { envelopeVolume } from './volume'

// Montée du pont : un appareil connecté au LAN ET à Internet recopie sur le serveur central les
// messages que le réseau local a reçus. Le serveur est la vérité, le LAN du « au mieux » : si un
// envoi échoue, on réessaie au cycle suivant (le serveur est idempotent par id).
//
// Module générique, sans notion métier ni serveur ni relais : tout est injecté. Les messages
// gardent leur auteur d'origine ; le pont n'est jamais une identité d'auteur.
//
// Durées (interval, maxInterval, gather) : en millisecondes. Volumes : en octets (voir volume.ts).
//
// Source : les messages REÇUS du réseau local, au fil de l'eau (jamais ceux de l'hôte, qui
// partent déjà par son propre moteur, ni ceux descendus du serveur, qui n'y remontent pas), plus
// ceux que l'appelant ajoute avec add() (rattrapage de ce que le relais gardait déjà).
// Ils attendent dans une file bornée EN MÉMOIRE (dédoublonnée par id, le plus ancien évincé en
// cas de débordement) : un redémarrage de l'application la perd.
// Un message sans signature ne peut pas être prouvé côté serveur : il est écarté et compté.
//
// Cycle : un lot d'au plus `batchSize` messages part en un seul envoi, avec un verdict par
// message, dans l'ordre :
// - done : enregistré (ou déjà connu du serveur), retiré de la file ;
// - retry : refus transitoire, remis en fin de file ; abandonné après `maxAttempts` verdicts retry ;
// - drop : refus définitif, retiré de la file.
// Un envoi qui échoue en entier (réseau, session...) garde tout et rallonge le délai (x2 à chaque
// échec, plafonné). Un lot plein est suivi tout de suite d'un autre, dans la limite de maxChain.
// Internet désactivé : aucun envoi ni cycle planifié, la file continue de se remplir ; il reprend
// au retour d'Internet.
//
// Déclenchement : un message ajouté à la file planifie un envoi dans `gather`, pour regrouper une
// rafale sans attendre le minuteur d'intervalle. Cette fenêtre n'est JAMAIS repoussée par les
// arrivées suivantes (un trafic continu ne retarde pas l'envoi indéfiniment), et elle ne fait
// qu'avancer un minuteur plus lointain, jamais reculer un minuteur plus proche.
// - Le délai croissant après échec reste prioritaire : pendant un recul, une arrivée ne raccourcit
//   rien.
// - Un message ajouté PENDANT un envoi lève un marqueur « nouveau » : en fin d'envoi, le suivant
//   part dans `gather`. Sans marqueur, le minuteur reprend l'intervalle normal : un message à
//   réessayer (retry) ne boucle donc pas au rythme du groupage.
// - Le minuteur d'intervalle ne sert plus qu'aux reprises, aux réessais et aux reculs.

export type BridgeUpVerdict = 'done' | 'retry' | 'drop'

export type BridgeUpResult = {
  verdict: BridgeUpVerdict
  // Cause du verdict, informative (code d'erreur du serveur...)
  reason?: string
}

export type BridgeUpEvent =
  // Fin d'un envoi : messages envoyés, enregistrés, à réessayer, abandonnés ; volume envoyé
  // (envois réussis seulement) ; messages encore en file
  | { kind: 'up_cycle'; sent: number; done: number; retried: number; dropped: number; volume: number; queued: number }
  // Message reçu du LAN mais écarté avant la file (non signé)
  | { kind: 'up_skipped'; id: string; reason: 'unsigned' }
  // Message abandonné : refus définitif du serveur ou trop de tentatives (reason 'attempts')
  | { kind: 'up_dropped'; id: string; reason: string }
  // File pleine : les plus anciens messages ont été évincés
  | { kind: 'up_overflow'; evicted: number }
  // Envoi impossible en entier (réseau, session...) : prochaine tentative dans `delay`
  | { kind: 'up_failed'; reason: string; delay: number }

export type BridgeUpDeps = {
  // Messages reçus du réseau local. Rend la fonction de désabonnement.
  subscribe: (cb: (env: Envelope) => void) => () => void
  // Envoie un lot (au plus batchSize). Un verdict par message, dans le même ordre.
  // Rejette si l'envoi entier échoue.
  send: (items: Envelope[]) => Promise<BridgeUpResult[]>
  // Interrupteur Internet de l'application
  internet: { enabled: () => boolean; subscribe: (cb: () => void) => () => void }
  interval?: number
  maxInterval?: number
  // Délai entre l'arrivée d'un message et son envoi (regroupe une rafale, jamais repoussé)
  gather?: number
  // Messages par envoi (le serveur en borne le nombre)
  batchSize?: number
  // Messages gardés en file au plus
  capacity?: number
  // Verdicts retry acceptés par message avant abandon
  maxAttempts?: number
  // Envois immédiats d'affilée quand les lots sont pleins
  maxChain?: number
  onEvent?: (e: BridgeUpEvent) => void
}

export interface BridgeUp {
  /** Démarre : file vide, abonnement aux messages du réseau local. */
  start(): void
  stop(): void
  /**
   * Ajoute des messages à la file comme s'ils venaient d'être reçus (rattrapage de ce que le
   * relais gardait déjà). Mêmes règles que le direct : non signés écartés, doublons ignorés,
   * file bornée. Sans effet tant que le pont n'est pas démarré.
   */
  add(envs: Envelope[]): void
}

type Entry = { env: Envelope; attempts: number }

// Raison d'un rejet : Error('x'), { code: 'x' } ou chaîne.
function reasonOf(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  if (e && typeof e === 'object' && 'code' in e) return String((e as { code: unknown }).code)
  return ''
}

export function createBridgeUp(deps: BridgeUpDeps): BridgeUp {
  const {
    subscribe,
    send,
    internet,
    interval = 10_000,
    maxInterval = 60_000,
    gather = 1_500,
    batchSize = 100,
    capacity = 1000,
    maxAttempts = 5,
    maxChain = 20,
    onEvent,
  } = deps

  // Ordre d'arrivée : Map garde l'ordre d'insertion
  const queue = new Map<string, Entry>()
  // Ids déjà réglés (enregistrés ou abandonnés), bornés : un message livré deux fois ne repart pas
  const settled = new Set<string>()
  let active = false
  // Chaque start() ouvre une génération : un envoi en vol après stop() ne change plus rien
  let generation = 0
  let inFlight = -1
  let failures = 0
  let chain = 0
  // Un message est entré dans la file depuis le début du dernier envoi : le suivant part dans `gather`
  let fresh = false
  // Instant (Date.now) auquel le minuteur en cours se déclenche
  let due = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let unsubscribeInternet: (() => void) | undefined
  let unsubscribeLan: (() => void) | undefined

  // Informatif : aucun comportement n'en dépend
  const emit = (e: BridgeUpEvent) => {
    try {
      onEvent?.(e)
    } catch {
      /* un observateur défaillant n'arrête pas le pont */
    }
  }

  function remember(id: string) {
    settled.add(id)
    if (settled.size > capacity) {
      const oldest = settled.values().next().value
      if (oldest !== undefined) settled.delete(oldest)
    }
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    const mine = generation
    due = Date.now() + delay
    timer = setTimeout(() => void cycle(mine), delay)
  }

  // Un message vient d'entrer dans la file : planifie son envoi dans `gather`.
  // - Pendant un envoi : rien, le marqueur `fresh` suffit (l'envoi replanifie en finissant).
  // - Pendant un recul après échec : rien, le délai croissant reste prioritaire.
  // - Internet coupé : rien, le retour d'Internet envoie tout de suite.
  // - Un minuteur déjà armé plus tôt est gardé : la fenêtre n'est jamais repoussée.
  function announce() {
    if (!active || failures > 0 || inFlight === generation || !internet.enabled()) return
    if (timer === undefined || Date.now() + gather < due) schedule(gather)
  }

  function receive(env: Envelope) {
    if (!active) return
    if (!env.sig) {
      emit({ kind: 'up_skipped', id: env.id, reason: 'unsigned' })
      return
    }
    if (queue.has(env.id) || settled.has(env.id)) return
    queue.set(env.id, { env, attempts: 0 })
    fresh = true
    if (queue.size > capacity) {
      let evicted = 0
      for (const id of queue.keys()) {
        if (queue.size <= capacity) break
        queue.delete(id)
        evicted += 1
      }
      emit({ kind: 'up_overflow', evicted })
    }
    announce()
  }

  function stop() {
    if (!active) return
    active = false
    generation += 1
    clearTimeout(timer)
    timer = undefined
    unsubscribeLan?.()
    unsubscribeLan = undefined
    unsubscribeInternet?.()
    unsubscribeInternet = undefined
    queue.clear()
    settled.clear()
    fresh = false
  }

  function start() {
    if (active) return
    active = true
    generation += 1
    queue.clear()
    settled.clear()
    failures = 0
    chain = 0
    fresh = false
    unsubscribeLan = subscribe(receive)
    unsubscribeInternet = internet.subscribe(() => {
      // Coupé : plus rien de planifié (un envoi déjà en vol finit, sans suite).
      if (!internet.enabled()) {
        clearTimeout(timer)
        timer = undefined
        return
      }
      // Revenu : envoyer tout de suite ce qui a attendu
      failures = 0
      chain = 0
      schedule(0)
    })
    schedule(0)
  }

  function add(envs: Envelope[]) {
    envs.forEach(receive)
  }

  async function cycle(mine: number) {
    if (mine !== generation || inFlight === mine) return
    // Le minuteur vient de se déclencher : plus rien n'est armé tant que l'envoi n'a pas replanifié
    timer = undefined
    inFlight = mine
    let delay: number | null = null
    try {
      delay = await flush(mine)
    } finally {
      if (inFlight === mine) inFlight = -1
    }
    if (delay !== null && mine === generation) schedule(delay)
  }

  // Un envoi. Rend le délai avant le suivant, ou null : arrêté ou Internet coupé, rien à planifier.
  async function flush(mine: number): Promise<number | null> {
    if (!internet.enabled()) return null
    if (queue.size === 0) {
      chain = 0
      fresh = false
      return interval
    }

    const batch = [...queue.entries()].slice(0, batchSize)
    const items = batch.map(([, entry]) => entry.env)
    // Tout ce qui est entré avant ce point est dans la file lue ci-dessus : seules les arrivées
    // pendant l'envoi lèveront de nouveau le marqueur
    fresh = false
    let results: BridgeUpResult[]
    try {
      results = await send(items)
      // Un verdict par message : sinon la réponse ne se rattache à rien, on réessaiera
      if (results.length !== items.length) throw new Error('bad_response')
    } catch (e) {
      if (mine !== generation) return null
      failures += 1
      const delay = Math.min(interval * 2 ** failures, maxInterval)
      emit({ kind: 'up_failed', reason: reasonOf(e), delay })
      // Le recul est prioritaire : le marqueur est ignoré, le prochain envoi reprendra toute la file
      return delay
    }
    if (mine !== generation) return null
    failures = 0

    let done = 0
    let retried = 0
    let dropped = 0
    batch.forEach(([id, entry], i) => {
      // Évincé pendant l'envoi : plus dans la file, rien à mettre à jour
      if (queue.get(id) !== entry) return
      const { verdict, reason } = results[i]!
      if (verdict === 'done') {
        queue.delete(id)
        remember(id)
        done += 1
        return
      }
      if (verdict === 'retry') {
        entry.attempts += 1
        queue.delete(id)
        if (entry.attempts >= maxAttempts) {
          remember(id)
          dropped += 1
          emit({ kind: 'up_dropped', id, reason: 'attempts' })
        } else {
          // Remis en fin de file : il ne bloque pas les messages suivants
          queue.set(id, entry)
          retried += 1
        }
        return
      }
      queue.delete(id)
      remember(id)
      dropped += 1
      emit({ kind: 'up_dropped', id, reason: reason ?? 'refused' })
    })

    const volume = items.reduce((sum, env) => sum + envelopeVolume(env), 0)
    emit({ kind: 'up_cycle', sent: items.length, done, retried, dropped, volume, queued: queue.size })

    // Lot plein et d'autres messages en attente : envoyer tout de suite, mais pas indéfiniment
    if (items.length === batchSize && queue.size > retried && chain < maxChain) {
      chain += 1
      return 0
    }
    chain = 0
    // Message arrivé pendant l'envoi : le groupage reprend. Sinon (retry compris) : rythme normal.
    return fresh ? gather : interval
  }

  return { start, stop, add }
}