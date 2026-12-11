// packages/ui/src/components/chat/Composer.tsx
'use client'

import { CornerDownLeft, Send, X } from 'lucide-react'
import { useLayoutEffect, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { cn } from '../../lib/utils'
import { typography } from '../../styles/ui'
import { chat } from '../../styles/ui/chat'
import { DEFAULT_MESSAGE_MAX_LENGTH, type ReplyPreview } from './types'

const MAX_FIELD_HEIGHT_PX = 160

export interface ComposerProps {
  value: string
  onChange: (value: string) => void
  onSubmit: (event: FormEvent) => unknown
  replyingTo: ReplyPreview | null
  onCancelReply: () => void
  // Créée par le parent : il peut donner le focus après « Répondre »
  inputRef: RefObject<HTMLTextAreaElement | null>
  maxLength?: number
}

export function Composer({
  value,
  onChange,
  onSubmit,
  replyingTo,
  onCancelReply,
  inputRef,
  maxLength = DEFAULT_MESSAGE_MAX_LENGTH,
}: ComposerProps) {
  // La zone grandit avec le texte (jusqu'à une hauteur max) et se réduit une fois vidée
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_FIELD_HEIGHT_PX)}px`
  }, [value, inputRef])

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Escape' && replyingTo) {
      e.preventDefault()
      return onCancelReply()
    }
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    // Écran tactile : Entrée = retour à la ligne, on envoie avec le bouton
    if (window.matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    e.currentTarget.form?.requestSubmit()
  }

  const nearLimit = value.length > maxLength * 0.9

  return (
    <form onSubmit={onSubmit} className={chat.composer}>
      {replyingTo && (
        <div className={chat.replyBar}>
          <CornerDownLeft className="size-3.5 shrink-0 text-primary" aria-hidden />
          <div className={cn(typography.xsmall, 'flex min-w-0 flex-1 items-center gap-2')}>
            <span className="shrink-0 font-semibold text-primary">{replyingTo.authorName ?? 'Un message'}</span>
            <span className="truncate text-foreground/65">{replyingTo.content}</span>
          </div>
          <button type="button" onClick={onCancelReply} aria-label="Annuler la citation" title="Annuler la citation" className={chat.iconButton}>
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      )}

      <div className={chat.composerBox}>
        <textarea
          ref={inputRef}
          value={value}
          rows={1}
          maxLength={maxLength}
          placeholder="Écrire un message"
          aria-label="Message"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className={cn(typography.small, 'text-sm text-foreground', chat.field)}
        />
        {/* mouseDown : garde le focus (et le clavier mobile ouvert) dans la zone de saisie */}
        <button
          type="submit"
          disabled={!value.trim()}
          aria-label="Envoyer"
          onMouseDown={(e) => e.preventDefault()}
          className={chat.sendButton}
        >
          <Send className="size-4" aria-hidden />
        </button>
      </div>

      {nearLimit && (
        <p className={cn(typography.xsmall, 'mt-1 text-right text-foreground/60')}>
          {value.length} / {maxLength}
        </p>
      )}
    </form>
  )
}
