//apps\chat\src\lan\format.ts
import type { RoomEvent } from '@attendancy/chat'

// Textes de l'inspecteur. Durées en millisecondes.

const REASONS: Record<string, string> = {
  bad_token: 'jeton refusé',
  not_member: 'accès refusé à ce salon',
  bad_hello: 'présentation invalide',
  author_reserved: "identité réservée à l'hôte",
  author_mismatch: "auteur différent de l'identité annoncée",
  bad_content: 'contenu vide ou trop long',
  bad_frame: 'trame inconnue',
  bad_version: 'version de protocole inconnue',
  bad_id: 'identifiant invalide',
  bad_channel: 'canal invalide',
  channel_limit: 'trop de canaux ouverts',
  rate_limited: 'trop de messages à la suite',
  not_connected: 'non connecté',
  closed: 'connexion fermée',
  stopped: 'connexion arrêtée',
  ack_timeout: 'pas de réponse du relais',
  unsupported: 'WebSocket indisponible',
  insecure_context: 'page sécurisée : ws:// bloqué',
  NotRunning: 'relais arrêté',
  unknown: 'cause inconnue',
}

// Code inconnu : affiché tel quel plutôt que masqué
export const reasonLabel = (reason: string) => REASONS[reason] ?? reason

const STATUSES = { idle: 'inactif', connecting: 'connexion', connected: 'connecté', closed: 'fermé' } as const

export type EventLine = { mark: string; text: string }

// La marque dit la gravité sans dépendre de la couleur : · information, ! à surveiller, ✕ échec
export function describeEvent(event: RoomEvent): EventLine {
  switch (event.kind) {
    case 'status':
      return {
        mark: event.failure ? '✕' : '·',
        text: `État : ${STATUSES[event.status]}${event.failure ? ` (${reasonLabel(event.failure)})` : ''}`,
      }
    case 'connecting':
      return { mark: '·', text: event.attempt === 0 ? 'Connexion…' : `Nouvelle tentative (${event.attempt})` }
    case 'welcome': {
      const omitted = event.omitted > 0 ? `, ${event.omitted} plus ancien(s) non reçu(s)` : ''
      const peers = event.peers !== null ? `, ${event.peers} appareil(s) connecté(s)` : ''
      return { mark: '·', text: `Bienvenue : ${event.backlog} message(s) rattrapé(s)${omitted}${peers}` }
    }
    case 'reject': {
      const retry = event.retryAfter !== null ? `, réessayer dans ${event.retryAfter} ms` : ''
      return { mark: '!', text: `Refus du relais : ${reasonLabel(event.reason)}${retry}` }
    }
    case 'dropped':
      return {
        mark: '!',
        text: event.cause === 'silence' ? 'Relais silencieux : connexion abandonnée' : 'Connexion perdue',
      }
    case 'reconnect':
      return { mark: '·', text: `Reconnexion n°${event.attempt} dans ${event.delay} ms` }
    case 'fatal':
      return { mark: '✕', text: `Refus définitif : ${reasonLabel(event.reason)}` }
    case 'snapshot':
      return { mark: '·', text: `Historique du relais lu : ${event.count} message(s)` }
    case 'resync':
      return { mark: '!', text: 'Retard rattrapé : relecture de l\'historique' }
    case 'ack':
      return { mark: '·', text: `Message confirmé en ${event.latency} ms` }
    case 'failed':
      return { mark: '✕', text: `Message refusé : ${reasonLabel(event.reason)}` }
  }
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const formatLatency = (latency: number | null) => (latency === null ? '–' : `${latency} ms`)
