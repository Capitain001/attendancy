// packages/ui/src/components/chat/StatusIcon.tsx
'use client'

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { cn } from '../../lib/utils'
import { chat } from '../../styles/ui/chat'

// Délai avant fermeture quand le pointeur quitte l'icône : laisse le temps d'atteindre le contenu
// (qui peut porter un bouton d'action) sans qu'il disparaisse.
const CLOSE_DELAY = 150

// Icône d'état d'un message, sans libellé : une infobulle courte dit ce qui se passe.
// Souris : s'ouvre au survol. Écran tactile et clavier : s'ouvre au toucher / à Entrée (le survol
// n'existe pas). `label` nomme l'icône pour les lecteurs d'écran, `children` est la phrase.
export function StatusIcon({
  icon,
  label,
  children,
  className,
}: {
  icon: ReactNode
  label: string
  children: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const show = () => {
    clearTimeout(timer.current)
    setOpen(true)
  }
  const hide = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(false), CLOSE_DELAY)
  }
  // Seule la souris survole : un doigt ne doit pas ouvrir puis refermer aussitôt
  const onMouse = (action: () => void) => (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') action()
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onPointerEnter={onMouse(show)}
          onPointerLeave={onMouse(hide)}
          className={cn(chat.statusButton, className)}
        >
          {icon}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={6}
        onPointerEnter={onMouse(show)}
        onPointerLeave={onMouse(hide)}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="flex w-56 flex-col gap-2 p-3 text-xs leading-snug"
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}
