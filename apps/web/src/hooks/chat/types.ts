// src/hooks/chat/types.ts
import type { RealtimeMessage } from './use-realtime-chat'

export type MessageStatus = 'pending' | 'sent' | 'failed' | 'unverified'

export type ReplyPreview = {
  id: string
  authorName: string | null // null = inconnu
  content: string | null // null = supprimé ou indisponible
  state: 'available' | 'deleted' | 'unknown'
}

// Pourquoi un message n'est pas parti : classé pour l'affichage (icône + phrase courte).
//   device    : l'appareil n'est pas enregistré sur ce serveur (clé de signature inconnue)
//   signature : la signature est refusée (clé différente de celle connue du serveur)
//   parent    : le message cité n'est pas encore sur le serveur (se résorbe seul)
//   access    : accès au canal refusé
//   other     : autre refus (texte du serveur)
export type MessageProblem = {
  kind: 'device' | 'signature' | 'parent' | 'access' | 'other'
  detail: string
}

// Message prêt à afficher : message du fil + dérivés propres à l'utilisateur courant
export type ChatMessage = RealtimeMessage & {
  isOwn: boolean
  status: MessageStatus
  replyTo: ReplyPreview | null
  // Absent = rien à signaler (message serveur, ou envoi en cours sans refus connu)
  problem?: MessageProblem | null
}

