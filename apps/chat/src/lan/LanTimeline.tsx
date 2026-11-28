//apps\chat\src\lan\LanTimeline.tsx
import type { RoomMessage } from '@attendancy/chat'
import { button, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { formatTime, reasonLabel } from './format'

// Messages du salon. Le défilement est natif : `flex-col-reverse` ancre la liste en bas, et les
// messages sont rendus du plus récent au plus ancien pour apparaître dans l'ordre normal.

export function LanTimeline({
  messages,
  onRetry,
}: {
  messages: RoomMessage[]
  onRetry: (id: string) => void
}) {
  if (messages.length === 0) {
    return (
      <p role="status" className={cn(typography.small, 'rounded-md border border-dashed border-foreground/20 p-6 text-center text-foreground/60')}>
        Aucun message pour l&apos;instant.
      </p>
    )
  }

  return (
    <ol
      aria-label="Messages du salon"
      className="flex h-[50vh] flex-col-reverse gap-2 overflow-y-auto rounded-md border border-foreground/10 p-3"
    >
      {[...messages].reverse().map((m) => (
        <li
          key={m.id}
          className={cn(
            'flex max-w-[85%] flex-col gap-0.5 rounded-md px-3 py-2',
            m.own ? 'self-end bg-primary/10' : 'self-start bg-foreground/5',
          )}
        >
          <span className={cn(typography.xsmall, 'text-foreground/60')}>
            {m.own ? 'Moi' : (m.authorName ?? 'Anonyme')} · {formatTime(m.createdAt)}
          </span>
          <p className={cn(typography.small, 'whitespace-pre-wrap break-words')}>{m.content}</p>
          {m.own && <Delivery message={m} onRetry={onRetry} />}
        </li>
      ))}
    </ol>
  )
}

// Le texte dit l'état : jamais la couleur seule
function Delivery({ message, onRetry }: { message: RoomMessage; onRetry: (id: string) => void }) {
  if (message.status === 'sending') {
    return <span className={cn(typography.xsmall, 'text-foreground/60')}>Envoi…</span>
  }
  if (message.status === 'sent') {
    return <span className={cn(typography.xsmall, 'text-foreground/60')}>✓ Confirmé par le relais</span>
  }
  return (
    <span className={cn(typography.xsmall, 'flex items-center gap-2 text-destructive')}>
      ✕ Refusé : {reasonLabel(message.reason ?? 'unknown')}
      <button type="button" onClick={() => onRetry(message.id)} className={cn(button.secondary, 'px-2 py-0.5 text-xs')}>
        Réessayer
      </button>
    </span>
  )
}
