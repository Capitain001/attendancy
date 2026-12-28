// packages/ui/src/components/navigation/horizontal-navigator.tsx
"use client"

// Le swipe horizontal est géré par le navigateur (scroll-snap), les chevrons ne font que défiler.

import { useRef, useState, type ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@ui/lib/utils"

interface HorizontalNavigatorProps {
  panels: ReactNode[]
  /** labels[i] = nom du panneau i, lu par les lecteurs d'écran. */
  labels: string[]
  className?: string
}

const chevronClasses =
  "absolute top-1/2 z-10 flex h-12 w-7 -translate-y-1/2 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function HorizontalNavigator({ panels, labels, className }: HorizontalNavigatorProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)

  const goTo = (target: number) => {
    const scroller = scrollerRef.current
    scroller?.scrollTo({ left: target * scroller.clientWidth, behavior: "smooth" })
  }

  return (
    <div className={cn("relative flex min-h-0 w-full flex-1 flex-col", className)}>
      <div
        ref={scrollerRef}
        onScroll={(e) =>
          setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))
        }
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]"
      >
        {panels.map((panel, i) => (
          <section
            key={labels[i]}
            aria-label={labels[i]}
            inert={i !== index}
            className="h-full w-full shrink-0 snap-start snap-always overflow-y-auto"
          >
            {panel}
          </section>
        ))}
      </div>

      {index > 0 && (
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          aria-label={`Voir : ${labels[index - 1]}`}
          className={cn(chevronClasses, "left-0")}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
      )}
      {index < panels.length - 1 && (
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          aria-label={`Voir : ${labels[index + 1]}`}
          className={cn(chevronClasses, "right-0")}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      )}
    </div>
  )
}
