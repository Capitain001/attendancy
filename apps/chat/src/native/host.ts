//apps\chat\src\native\host.ts
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import type { Envelope, HostBridge } from '@attendancy/chat'
import type { HubController, HubInfo, HubStartOptions } from '@attendancy/ui'

// Couche native de l'hôte : le relais (commandes lan_host_*) vu par l'interface sous la forme
// de HubController (HostLan) et de HostBridge (transport local de l'hôte).
// Noms d'événements : identiques côté Rust (src-tauri/src/lan.rs).
const EVENT_MESSAGE = 'lan-host-message'
const EVENT_RESYNC = 'lan-host-resync'

// Annonce du salon sur le réseau (balise UDP) : tant que le relais est ouvert, la couche native
// diffuse `name` et le port toutes les 2 s, pour que les invités le trouvent sans saisir d'adresse.
export type HostAnnounce = { name: string; room: string }

// Ouvre le relais, avec ou sans annonce. HubController.start n'a pas d'annonce : la séance de la
// page /local passe par le QR, pas par la découverte.
export const tauriHostStart = (options: HubStartOptions & { announce?: HostAnnounce }) =>
  invoke<HubInfo>('lan_host_start', { options })

export const tauriHub: HubController = {
  start: tauriHostStart,
  stop: () => invoke<void>('lan_host_stop'),
  // Même type que HubController.current : il porte aussi le jeton et l'identifiant de séance
  current: () => invoke<Awaited<ReturnType<HubController['current']>>>('lan_host_current'),
}

// `listen` est asynchrone : l'abonnement n'est effectif qu'une fois sa promesse résolue.
// Or le transport local s'abonne PUIS lit l'instantané, et la garantie « rien ne se perd entre
// les deux » ne tient que si l'abonnement est réellement posé avant la lecture. snapshot() attend
// donc les abonnements en cours.
const registrations = new Set<Promise<UnlistenFn>>()

function subscribe<T>(event: string, cb: (payload: T) => void): () => void {
  const registration = listen<T>(event, (e) => cb(e.payload))
  registrations.add(registration)
  const settled = () => void registrations.delete(registration)
  registration.then(settled, settled)
  // Se désabonner avant la fin de l'abonnement est permis : on le retire dès qu'il est posé
  return () => void registration.then((off) => off()).catch(() => {})
}

// Refus du relais : l'erreur transmise est { code, message } (voir LanError côté Rust), que
// le transport local lit pour distinguer un refus de message d'une panne du relais.
export const tauriHostBridge: HostBridge = {
  post: (env) => invoke<boolean>('lan_host_post', { env }),
  onMessage: (cb) => subscribe<Envelope>(EVENT_MESSAGE, cb),
  onResync: (cb) => {
    const off = subscribe<null>(EVENT_RESYNC, () => cb())
    // Retour au premier plan : les événements émis pendant la pause de la WebView sont perdus
    const onVisible = () => {
      if (document.visibilityState === 'visible') cb()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      off()
      document.removeEventListener('visibilitychange', onVisible)
    }
  },
  snapshot: async () => {
    await Promise.allSettled([...registrations])
    return invoke<Envelope[]>('lan_host_snapshot')
  },
}

// Descente du pont : insère dans le salon LAN un message d'un AUTRE auteur, venu du serveur
// central. Distinct de HostBridge (les messages de l'hôte lui-même) : l'auteur reste celui du
// message, l'identité du pont n'est jamais celle d'un auteur. Le relais ne rend pas ces messages
// par `onMessage` : le pont ne les remonte donc pas au serveur.
// true = nouveau message, false = déjà connu. Rejette avec { code } : raison du relais
// (`not_member`, `bad_author`, `bad_content`...) ou `NotRunning`.
export type HostRelayedBridge = {
  postRelayed(env: Envelope): Promise<boolean>
}

export const tauriHostRelayed: HostRelayedBridge = {
  postRelayed: (env) => invoke<boolean>('lan_host_post_relayed', { env }),
}

// Nombre d'appareils connectés au relais (l'hôte n'est pas un client). Lecture ponctuelle :
// le relais ne diffuse pas ce nombre.
export const tauriHostPeers = () => invoke<number>('lan_host_peers')
