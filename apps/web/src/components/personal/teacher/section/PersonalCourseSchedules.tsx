// src/components/personal/teacher/section/PersonalCourseSchedules.tsx
// Panneau « Séances planifiées » de la fiche du cours : liste + accès au formulaire de séance.
// Présentation seule : l'écran fournit les événements et les callbacks.
import Link from 'next/link'
import { Calendar, Plus } from 'lucide-react'

import type { ScheduleEvent } from '@/components/event-calendar'
import { cn, formatDate, formatTime } from '@/lib/utils'
import {
    resolveScheduleUiStatus,
    SCHEDULE_UI_STATUS_LABEL,
    type ScheduleUiStatus,
} from '@/services/schedule/policy'

// ═══ STYLES ═════════════════════════════════════════════════════════════

// Panneau : en-tête teinté + corps sur fond de page.
const panel = 'overflow-hidden rounded-xs border border-foreground/15'
const panelHeader = 'flex items-center gap-2 bg-foreground/[0.04] px-4 py-3'
const panelTitle = 'text-xs font-semibold uppercase tracking-wider text-foreground/75'
// Action secondaire : bouton compact et sobre (pas d'effet ripple), texte en xs.
const addButton =
    'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xs border border-foreground/15 px-3 text-xs font-medium text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

// Nombre max de séances listées : le reste renvoie au planning.
const MAX_VISIBLE = 5

// Séances terminées, manquées ou annulées : ne passent pas avant celles qui restent à faire.
const PAST_STATUSES: ReadonlySet<ScheduleUiStatus> = new Set(['COMPLETED', 'MISSED', 'CANCELED'])

type Props = {
    // Séances du cours, triées par date croissante
    events: ScheduleEvent[]
    // Planning complet de la classe (lien « autres séances »)
    planningHref: string
    // Absent = planification indisponible : ni bouton d'ajout
    onAdd?: () => void
    // Absent = lignes en lecture seule (le formulaire n'est pas disponible)
    onSelect?: (event: ScheduleEvent) => void
}

export function PersonalCourseSchedules({ events, planningHref, onAdd, onSelect }: Props) {
    const now = new Date()
    const rows = events.map((event) => ({
        event,
        // Statut affichable dérivé du statut DB + du temps (en cours, manquée...)
        status: resolveScheduleUiStatus(
            { status: event.meta.status ?? 'PENDING', startTime: event.start, endTime: event.end },
            now,
        ),
    }))

    // À venir d'abord : une séance passée ne doit pas masquer celles qui restent.
    // Si tout est passé, on montre les dernières.
    const upcoming = rows.filter(({ status }) => !PAST_STATUSES.has(status))
    const visible = (upcoming.length > 0 ? upcoming : rows.slice(-MAX_VISIBLE)).slice(0, MAX_VISIBLE)
    const hidden = rows.length - visible.length

    return (
        <section className={panel}>
            <div className={panelHeader}>
                <Calendar aria-hidden="true" className="size-4 text-primary" />
                <h2 className={panelTitle}>Séances planifiées</h2>
                {/* Avec des séances : le bouton vit dans l'en-tête, hors de la liste */}
                {onAdd && rows.length > 0 && (
                    <button type="button" onClick={onAdd} className={cn(addButton, 'ml-auto')}>
                        <Plus aria-hidden="true" className="size-3.5" />
                        Planifier
                    </button>
                )}
            </div>

            {rows.length === 0 ? (
                <div className="flex flex-col items-start gap-3 p-4">
                    <p className="text-sm text-foreground/60">Aucune séance planifiée.</p>
                    {onAdd && (
                        <button type="button" onClick={onAdd} className={addButton}>
                            <Plus aria-hidden="true" className="size-3.5" />
                            Planifier une séance
                        </button>
                    )}
                </div>
            ) : (
                <ul className="divide-y divide-foreground/10">
                    {visible.map(({ event, status }) => {
                        const content = (
                            <>
                                <div className="min-w-0 flex-1">
                                    <p
                                        className={cn(
                                            'text-sm font-medium capitalize',
                                            status === 'CANCELED' && 'line-through',
                                        )}
                                    >
                                        {formatDate(event.start, 'EEE d MMM')}
                                    </p>
                                    <p className="text-xs text-foreground/60">
                                        {formatTime(event.start, 'h')} – {formatTime(event.end, 'h')}
                                        {event.location ? ` · ${event.location}` : ''}
                                    </p>
                                </div>
                                {/* Libellé canonique (source unique : policy.ts) */}
                                <span className="shrink-0 rounded-sm bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-foreground/70">
                                    {SCHEDULE_UI_STATUS_LABEL[status]}
                                </span>
                            </>
                        )

                        return (
                            <li key={event.id}>
                                {onSelect ? (
                                    <button
                                        type="button"
                                        onClick={() => onSelect(event)}
                                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.03] focus-visible:outline-none"
                                    >
                                        {content}
                                    </button>
                                ) : (
                                    <div className="flex items-center gap-3 px-4 py-3">{content}</div>
                                )}
                            </li>
                        )
                    })}
                    {hidden > 0 && (
                        <li>
                            <Link
                                href={planningHref}
                                className="block px-4 py-3 text-xs text-foreground/60 underline-offset-4 transition-colors hover:text-foreground hover:underline"
                            >
                                + {hidden} autre{hidden > 1 ? 's' : ''} séance{hidden > 1 ? 's' : ''} · Voir le
                                planning
                            </Link>
                        </li>
                    )}
                </ul>
            )}
        </section>
    )
}
