// packages/ui/src/components/chat/types.ts
//packages\ui\src\components\chat\types.ts
import type { FormEvent, ReactNode } from 'react'

export const DEFAULT_MESSAGE_MAX_LENGTH = 4000
export const DEFAULT_ANONYMOUS_NAME = 'Anonyme'

export type MessageStatus = 'pending' | 'sent' | 'failed' | 'unverified'

// Pourquoi un message n'est pas parti (voir apps/web/src/hooks/chat/types.ts, même union) :
//   device    : l'appareil n'est pas enregistré sur ce serveur (clé de signature inconnue)
//   signature : signature refusée (clé différente de celle connue du serveur)
//   parent    : le message cité n'est pas encore sur le serveur (se résorbe seul)
//   access    : accès au canal refusé
//   other     : autre refus (texte du serveur dans `detail`)
export type MessageProblem = {
  kind: 'device' | 'signature' | 'parent' | 'access' | 'other'
  detail: string
}

export type ReplyPreview = {
  id: string
  authorName: string | null
  content: string | null
  state: 'available' | 'deleted' | 'unknown'
}

export type ChatMessage = {
  id: string
  content: string
  parentId: string | null
  createdAt: string
  editedAt: string | null
  // updatedAt : version du profil, pour rafraîchir un avatar remplacé (même URL, nouveau contenu)
  user: { id: string | null; name: string; avatarUrl?: string | null; updatedAt?: string | null }
  isOwn: boolean
  status: MessageStatus
  replyTo: ReplyPreview | null
  problem?: MessageProblem | null
}

export interface MessageActions {
  onReply: (id: string) => void
  onJump: (id: string) => void
  onEdit: (id: string, content: string) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
  onRetry: (id: string, options?: { withoutReply?: boolean }) => unknown
  onDiscard: (id: string) => unknown
  // Réenregistre cet appareil auprès du serveur ; true = fait. Absent : le bouton n'est pas proposé.
  onFixDevice?: () => Promise<boolean>
}

export interface ChatThreadProps {
  title: string
  /** Emplacement avant le titre (ex. lien de retour sur mobile) */
  leading?: ReactNode
  messages: ChatMessage[]
  loading: boolean
  newMessage: string
  setNewMessage: (value: string) => void
  sendMessage: (event: FormEvent) => unknown
  replyingTo: ReplyPreview | null
  startReply: (id: string) => void
  cancelReply: () => void
  hasMore: boolean
  loadOlderMessages: () => unknown
  jumpToMessage: (id: string) => Promise<boolean>
  isLoadingOlder: boolean
  retryMessage: (id: string, options?: { withoutReply?: boolean }) => unknown
  editMessage: (id: string, content: string) => Promise<boolean>
  deleteMessage: (id: string) => Promise<boolean>
  discardMessage: (id: string) => unknown
  isConnected: boolean
  otherUsers: readonly unknown[]
  typingUsers: ReadonlyArray<{ name?: string | null }>
  isMuted: boolean
  toggleMute: () => void
  fixDevice?: () => Promise<boolean>
  maxLength?: number
  anonymousName?: string
}
