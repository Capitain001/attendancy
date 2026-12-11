//apps\chat\src\lan\LanTimeline.tsx
import { AlertCircle, Check, Clock, MessagesSquare } from 'lucide-react'
import type { RoomMessage } from '@attendancy/chat'
import { chat } from '@attendancy/ui/styles/ui/chat'
import { cn } from '@/lib/utils'
import { formatTime, reasonLabel } from './format'

// Messages du salon. Le défilement est natif : `flex-col-reverse` ancre la liste en bas, et les
// messages sont rendus du plus récent au plus ancien pour apparaître dans l'ordre normal.
// Même langage visuel que le chat en ligne (bulles, états en icône + texte).

export function LanTimeline({
  messages,
  onRetry,
}: {
  messages: RoomMessage[]
  onRetry: (id: string) => void
}) {
  if (messages.length === 0) {
    return (
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-chat-row-active text-foreground/70">
          <MessagesSquare className="size-6" aria-hidden />
        </span>
        <p className="text-sm text-foreground/70">Aucun message pour l&apos;instant. Écrivez le premier ci-dessous.</p>
      </div>
    )
  }

  return (
    <ol
      aria-label="Messages du salon"
      className="flex min-h-0 flex-1 flex-col-reverse gap-1.5 overflow-y-auto overscroll-contain px-3 py-4 md:px-6"
    >
      {[...messages].reverse().map((m) => (
        <li key={m.id} className={cn('flex flex-col', m.own ? 'items-end' : 'items-start')}>
          {!m.own && <span className="mb-1 px-1 text-xs font-medium text-foreground/70">{m.authorName ?? 'Anonyme'}</span>}
          <div className={cn(chat.bubble, 'max-w-[min(36rem,85%)]', m.own ? chat.bubbleOwn : chat.bubbleOther, m.status === 'sending' && chat.bubbleSending, m.status === 'failed' && chat.bubbleFailed)}>
            <p className="whitespace-pre-wrap text-sm">{m.content}</p>
          </div>
          <div className="mt-1 flex items-center gap-2 px-1 text-xs text-foreground/55">
            <time>{formatTime(m.createdAt)}</time>
            {m.own && <Delivery message={m} onRetry={onRetry} />}
          </div>
        </li>
      ))}
    </ol>
  )
}

// Le texte dit l'état : jamais la couleur seule (l'icône l'accompagne)
function Delivery({ message, onRetry }: { message: RoomMessage; onRetry: (id: string) => void }) {
  if (message.status === 'sending') {
    return (
      <span className="inline-flex items-center gap-1">
        <Clock className="size-3" aria-hidden /> Envoi…
      </span>
    )
  }
  if (message.status === 'sent') {
    return (
      <span className="inline-flex items-center gap-1">
        <Check className="size-3.5" aria-hidden /> Confirmé par le relais
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-2 text-destructive">
      <AlertCircle className="size-3.5" aria-hidden /> Refusé : {reasonLabel(message.reason ?? 'unknown')}
      <button type="button" onClick={() => onRetry(message.id)} className={chat.textButton}>
        Réessayer
      </button>
    </span>
  )
}
