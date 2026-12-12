// packages/ui/src/components/chat/MessageBubble.tsx
'use client'

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AlertCircle, CheckCheck, Clock, Hourglass, KeyRound, Lock, Pencil, Reply, ShieldAlert, Trash2, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '../../lib/utils'
import { typography } from '../../styles/ui'
import { chat } from '../../styles/ui/chat'
import {
  DEFAULT_MESSAGE_MAX_LENGTH,
  type ChatMessage,
  type MessageActions,
  type ReplyPreview,
} from './types'
import { formatTime } from './utils'
import { StatusIcon } from './StatusIcon'
import { UserIcon } from '../users/UserIcon'

export interface MessageBubbleProps {
  message: ChatMessage
  showAuthor: boolean
  highlighted: boolean
  actions: MessageActions
  maxLength?: number
}

function ReplyQuote({
  reply,
  own,
  onJump,
}: {
  reply: ReplyPreview
  own: boolean
  onJump: (id: string) => void
}) {
  const quoteTone = own ? chat.quoteOwn : chat.quoteOther

  if (reply.state === 'deleted') {
    return <p className={cn(chat.quote, quoteTone, 'text-xs italic opacity-80')}>Message supprimé</p>
  }
  if (reply.state === 'unknown') {
    return <p className={cn(chat.quote, quoteTone, 'text-xs italic opacity-80')}>Message d&apos;origine indisponible</p>
  }

  return (
    <button
      type="button"
      onClick={() => onJump(reply.id)}
      aria-label={`Aller au message de ${reply.authorName ?? 'cet auteur'}`}
      className={cn(chat.quote, quoteTone, 'min-w-0 gap-0.5 hover:opacity-85', chat.focus)}
    >
      <span className="flex items-center gap-1 text-xs font-semibold">
        <span className="truncate">{reply.authorName || 'Utilisateur'}</span>
      </span>
      <span className={cn('line-clamp-2 text-xs italic', own ? chat.quoteTextOwn : chat.quoteTextOther)}>
        {reply.content || '...'}
      </span>
    </button>
  )
}

function MessageEditor({
  initial,
  maxLength,
  onSave,
  onCancel,
}: {
  initial: string
  maxLength: number
  onSave: (content: string) => Promise<boolean>
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  const trimmed = draft.trim()
  const canSave = !saving && trimmed.length > 0 && trimmed !== initial.trim()

  async function save() {
    if (!canSave) return
    setSaving(true)
    // Succès : le parent ferme l'éditeur. Échec : le toast est déjà affiché, on reste en édition.
    const ok = await onSave(trimmed)
    if (!ok) setSaving(false)
  }

  return (
    <div className="flex flex-col gap-2">
      <textarea
        ref={ref}
        value={draft}
        rows={2}
        maxLength={maxLength}
        aria-label="Modifier le message"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') return onCancel()
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
        className={chat.editor}
      />
      <div className="flex justify-end gap-1">
        <button type="button" onClick={onCancel} className={chat.textButton}>
          Annuler
        </button>
        <button type="button" onClick={() => void save()} disabled={!canSave} className={cn(chat.textButton, 'font-medium text-foreground')}>
          Enregistrer
        </button>
      </div>
    </div>
  )
}

// Maintien appuyé sur la bulle = copier le texte. Court : un toucher ordinaire ne copie pas.
const LONG_PRESS = 450
// Au-delà de ce déplacement (px) le geste est un défilement, pas un maintien
const LONG_PRESS_TOLERANCE = 10

// Bouton de réparation d'un appareil non enregistré : occupé pendant l'appel, l'issue est annoncée
// par l'application (toast) puisqu'elle dépend du réseau.
function FixDeviceButton({ onFix }: { onFix: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await onFix()
        } finally {
          setBusy(false)
        }
      }}
      className={cn(chat.textButton, 'self-start bg-chat-row-hover font-medium text-foreground')}
    >
      {busy ? 'Enregistrement…' : "Enregistrer l'appareil"}
    </button>
  )
}

// État de livraison en icône seule ; la phrase courte s'affiche au survol ou au toucher.
function Delivery({ message, actions }: { message: ChatMessage; actions: MessageActions }) {
  const { status, problem } = message

  if (problem) {
    const neutral = problem.kind === 'parent'
    const tone = neutral ? 'text-foreground/70' : 'text-destructive'
    const view = {
      device: {
        icon: <KeyRound className="size-3.5" aria-hidden />,
        label: 'Appareil non enregistré',
        text: "Cet appareil n'est pas enregistré sur le serveur : le message partira dès qu'il l'est.",
      },
      signature: {
        icon: <ShieldAlert className="size-3.5" aria-hidden />,
        label: 'Signature refusée',
        text: "Le serveur refuse la signature de cet appareil. L'onglet Compte explique quoi faire.",
      },
      parent: {
        icon: <Hourglass className="size-3.5" aria-hidden />,
        label: 'En attente du message cité',
        text: "Le message cité n'est pas encore sur le serveur : l'envoi reprend tout seul.",
      },
      access: {
        icon: <Lock className="size-3.5" aria-hidden />,
        label: 'Accès refusé',
        text: "Vous n'avez plus accès à ce canal.",
      },
      other: {
        icon: <AlertCircle className="size-3.5" aria-hidden />,
        label: 'Envoi refusé',
        text: problem.detail,
      },
    }[problem.kind]
    return (
      <StatusIcon icon={view.icon} label={view.label} className={tone}>
        <p>{view.text}</p>
        {problem.kind === 'device' && actions.onFixDevice && <FixDeviceButton onFix={actions.onFixDevice} />}
      </StatusIcon>
    )
  }

  if (status === 'failed') {
    return (
      <StatusIcon icon={<AlertCircle className="size-3.5" aria-hidden />} label="Envoi refusé" className="text-destructive">
        <p>L&apos;envoi a été refusé. Vous pouvez réessayer ou abandonner ce message.</p>
      </StatusIcon>
    )
  }
  if (status === 'pending') {
    return (
      <StatusIcon icon={<Clock className="size-3 animate-pulse motion-reduce:animate-none" aria-hidden />} label="En attente d'envoi">
        <p>Message gardé sur cet appareil : il part dès que la connexion revient.</p>
      </StatusIcon>
    )
  }
  if (status === 'unverified') {
    return (
      <StatusIcon icon={<WifiOff className="size-3" aria-hidden />} label="Reçu en local">
        <p>Reçu par le réseau local : l&apos;expéditeur est déclaré, pas vérifié, et le serveur n&apos;a pas encore confirmé ce message.</p>
      </StatusIcon>
    )
  }
  // Confirmé : seulement pour ses propres messages (celui des autres n'a rien à signaler)
  // Pas de popover : le double check se suffit à lui-même
  return message.isOwn ? <CheckCheck className="size-3.5" role="img" aria-label="Envoyé" /> : null
}

export function MessageBubble({
  message,
  showAuthor,
  highlighted,
  actions,
  maxLength = DEFAULT_MESSAGE_MAX_LENGTH,
}: MessageBubbleProps) {
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const own = message.isOwn
  const { status } = message
  const confirmed = status === 'sent'

  // Maintien : copier. Le minuteur est annulé par un relâchement, une sortie ou un déplacement.
  const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pressOrigin = useRef<{ x: number; y: number } | null>(null)
  const copied = useRef(false)

  useEffect(() => () => clearTimeout(pressTimer.current), [])

  const cancelPress = () => {
    clearTimeout(pressTimer.current)
    pressOrigin.current = null
  }
  const startPress = (e: ReactPointerEvent) => {
    if (editing || (e.pointerType === 'mouse' && e.button !== 0)) return
    if ((e.target as Element | null)?.closest('button, a, textarea, input')) return
    copied.current = false
    pressOrigin.current = { x: e.clientX, y: e.clientY }
    pressTimer.current = setTimeout(() => {
      copied.current = true
      navigator.vibrate?.(12)
      navigator.clipboard
        .writeText(message.content)
        .then(() => toast.success('Message copié'))
        .catch(() => toast.error('Copie impossible'))
    }, LONG_PRESS)
  }
  const movePress = (e: ReactPointerEvent) => {
    const origin = pressOrigin.current
    if (origin && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > LONG_PRESS_TOLERANCE) cancelPress()
  }

  return (
    <li
      data-message-id={message.id}
      className={cn(
        'group relative w-full px-3 py-1.5 transition-colors hover:bg-chat-row-hover',
        chat.row,
        own && 'flex-row-reverse',
        showAuthor ? 'mt-3' : 'mt-1',
      )}
    >
      {/* Avatar des pairs, une fois par groupe ; une cale garde les bulles alignées dans le groupe */}
      {!own &&
        (showAuthor ? (
          <UserIcon
            name={message.user.name}
            avatarUrl={message.user.avatarUrl}
            updatedAt={message.user.updatedAt}
            className={chat.avatar}
          />
        ) : (
          <span aria-hidden className={chat.avatarSpacer} />
        ))}

      <div className={cn(chat.body, own ? 'items-end' : 'items-start')}>
        {showAuthor && !own && <span className={cn(typography.xsmall, chat.author)}>{message.user.name}</span>}

        <div
          onPointerDown={startPress}
          onPointerMove={movePress}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          // Le menu contextuel du système suit un maintien : on le retire seulement si on a copié
          onContextMenu={(e) => copied.current && e.preventDefault()}
          className={cn(
            chat.bubble,
            own ? chat.bubbleOwn : chat.bubbleOther,
            status === 'pending' && chat.bubbleSending,
            status === 'failed' && chat.bubbleFailed,
            highlighted && chat.highlight,
          )}
        >
          {message.replyTo && <ReplyQuote reply={message.replyTo} own={own} onJump={actions.onJump} />}

          {editing ? (
            <MessageEditor
              initial={message.content}
              maxLength={maxLength}
              onCancel={() => setEditing(false)}
              onSave={async (content) => {
                const ok = await actions.onEdit(message.id, content)
                if (ok) setEditing(false)
                return ok
              }}
            />
          ) : (
            <p className={cn(typography.small, 'whitespace-pre-wrap break-words leading-relaxed ')}>{message.content}</p>
          )}

          {/* Pied de bulle : heure, « modifié », état en icône */}
          <div className={cn(chat.footer, own ? chat.footerOwn : chat.footerOther)}>
            {message.editedAt && <span title={`Modifié à ${formatTime(message.editedAt)}`}>modifié</span>}
            <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
            <Delivery message={message} actions={actions} />
          </div>
        </div>

        {confirmed && own && !editing && (
          <div className={cn(typography.xsmall, chat.meta, 'justify-end')}>
            <span className={chat.actions}>
              {confirmingDelete ? (
                <span role="group" aria-label="Confirmer la suppression" className="flex items-center gap-1">
                  <span>Supprimer ce message ?</span>
                  <button
                    type="button"
                    className={cn(chat.textButton, 'text-destructive')}
                    onClick={async () => {
                      const ok = await actions.onDelete(message.id)
                      if (!ok) setConfirmingDelete(false)
                    }}
                  >
                    Supprimer
                  </button>
                  {/* Focus sur l'option sûre : Entrée ne supprime pas par réflexe */}
                  <button type="button" autoFocus className={chat.textButton} onClick={() => setConfirmingDelete(false)}>
                    Annuler
                  </button>
                </span>
              ) : (
                <>
                  <button type="button" aria-label="Modifier" title="Modifier" className={chat.iconButton} onClick={() => setEditing(true)}>
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button type="button" aria-label="Supprimer" title="Supprimer" className={chat.iconButton} onClick={() => setConfirmingDelete(true)}>
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </>
              )}
            </span>
          </div>
        )}

        {status === 'failed' && (
          <div role="group" aria-label="Actions sur l'envoi échoué" className={cn(typography.xsmall, 'mt-1 flex flex-wrap gap-1')}>
            <button type="button" className={chat.textButton} onClick={() => actions.onRetry(message.id)}>
              Réessayer
            </button>
            {/* Parent supprimé ou introuvable : un simple réessai échouerait encore */}
            {message.replyTo && message.replyTo.state !== 'available' && (
              <button type="button" className={chat.textButton} onClick={() => actions.onRetry(message.id, { withoutReply: true })}>
                Envoyer sans citation
              </button>
            )}
            <button type="button" className={cn(chat.textButton, 'text-destructive')} onClick={() => actions.onDiscard(message.id)}>
              Abandonner
            </button>
          </div>
        )}
      </div>

      {/* Barre au survol : « Citer » (position de repli reprise de MessageItem) */}
      {confirmed && !editing && !confirmingDelete && (
        <div
          className={cn(
            'absolute top-2 flex items-center gap-0.5 rounded-md border border-border/60 bg-background/95 px-1 py-0.5 shadow-xs backdrop-blur-xs',
            'pointer-events-none opacity-0 transition-opacity',
            'group-hover:pointer-events-auto group-hover:opacity-100',
            'focus-within:pointer-events-auto focus-within:opacity-100',
            own ? 'left-6' : 'right-6',
          )}
        >
          <button
            type="button"
            aria-label="Citer ce message"
            title="Citer ce message"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            onClick={() => actions.onReply(message.id)}
          >
            <Reply className="size-3.5" aria-hidden />
          </button>
        </div>
      )}
    </li>
  )
}