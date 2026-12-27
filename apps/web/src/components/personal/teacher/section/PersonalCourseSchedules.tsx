// src/components/personal/teacher/section/PersonalCourseSchedules.tsx
// Panneau « Séances planifiées » de la fiche du cours : liste + accès au formulaire de séance.
// Présentation seule : l'écran fournit les événements et les callbacks.
import Link from 'next/link'
import { Plus } from 'lucide-react'

import type { ScheduleEvent } from '@/components/event-calendar'
import { cn, formatDate, formatTime } from '@/lib/utils'
import {
    resolveScheduleUiStatus,
    SCHEDULE_UI_STATUS_LABEL,
    type ScheduleUiStatus,
} from '@/services/schedule/policy'

// ═══ STYLES ═════════════════════════════════════════════════════════════

const panelHeader = 'flex items-center justify-between gap-4 pb-1'
const panelTitle = 'text-sm font-semibold text-foreground'
// Action secondaire : simple texte, sans cadre.
const addButton =
    'inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xs text-sm text-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const row = 'flex w-full items-center gap-3 py-3'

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
        <section>
            <div className={panelHeader}>
                <h2 className={panelTitle}>Séances</h2>
                {/* Avec des séances : le bouton vit dans l'en-tête, hors de la liste */}
                {onAdd && rows.length > 0 && (
                    <button type="button" onClick={onAdd} className={addButton}>
                        <Plus aria-hidden="true" className="size-3.5" />
                        Planifier
                    </button>
                )}
            </div>

            {rows.length === 0 ? (
                <div className="flex flex-col items-start gap-2 py-3">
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
                                <span
                                    className={cn(
                                        'min-w-0 flex-1 text-sm capitalize',
                                        status === 'CANCELED' && 'line-through',
                                    )}
                                >
                                    {formatDate(event.start, 'EEE d MMM')}
                                </span>
                                <span className="shrink-0 text-xs tabular-nums text-foreground/50">
                                    {formatTime(event.start, 'h')} – {formatTime(event.end, 'h')}
                                </span>
                                {/* Libellé canonique (source unique : policy.ts) */}
                                <span className="w-20 shrink-0 text-right text-xs text-foreground/50">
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
                                        className={cn(
                                            row,
                                            'cursor-pointer text-left transition-colors hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.03] focus-visible:outline-none',
                                        )}
                                    >
                                        {content}
                                    </button>
                                ) : (
                                    <div className={row}>{content}</div>
                                )}
                            </li>
                        )
                    })}
                    {hidden > 0 && (
                        <li>
                            <Link
                                href={planningHref}
                                className="block py-3 text-xs text-foreground/60 underline-offset-4 transition-colors hover:text-foreground hover:underline"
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