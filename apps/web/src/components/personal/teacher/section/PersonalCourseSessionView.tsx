// src/components/personal/teacher/section/PersonalCourseSessionView.tsx
// Lecture seule d'une séance depuis la fiche du cours : détails + export des présences.
'use client'

import { useState, type ReactNode } from 'react'
import { format } from 'date-fns/format'
import { differenceInMinutes } from 'date-fns/differenceInMinutes'
import { fr } from 'date-fns/locale'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import type { ScheduleEvent } from '@/components/event-calendar'
import { formatDurationMinutes } from '@/components/teacher/planning/utils'
import { Button } from '@/components/ui/button'
import { cn, formatTime } from '@/lib/utils'
import { resolveScheduleUiStatus, SCHEDULE_UI_STATUS_LABEL } from '@/services/schedule/policy'
import { getScheduleReportAction } from '@/services/session'

type Props = {
    event: ScheduleEvent
    className: string
    courseName: string
    groupName?: string
    onClose: () => void
}

export function PersonalCourseSessionView({ event, className, courseName, groupName, onClose }: Props) {
    const [isExporting, setIsExporting] = useState(false)

    const status = resolveScheduleUiStatus(
        { status: event.meta.status ?? 'PENDING', startTime: event.start, endTime: event.end },
        new Date(),
    )
    // Les présences n'existent que pour une séance effectuée.
    const canExport = status === 'COMPLETED'

    async function handleExport() {
        setIsExporting(true)
        try {
            const res = await getScheduleReportAction(event.id)
            if (!res.data) {
                toast.error(res.error)
                return
            }
            // Chargement paresseux : jsPDF reste hors du bundle initial.
            const pdf = await import('@/lib/export/session-attendance/pdf')
            await pdf.buildAndDownloadSessionAttendancePDF(res.data)
            toast.success('Rapport de présence téléchargé en PDF.')
        } catch {
            toast.error('Impossible de générer le rapport PDF.')
        } finally {
            setIsExporting(false)
        }
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
                <h2 className="text-center text-xl font-medium">Détails de la séance</h2>
                <p className="mt-4 text-center text-sm text-muted-foreground">
                    <span className="capitalize">{format(event.start, 'EEEE d MMMM', { locale: fr })}</span>
                    {' · '}
                    {formatDurationMinutes(differenceInMinutes(event.end, event.start))}
                    <span className={cn(status === 'MISSED' && 'text-orange-600 dark:text-orange-400')}>
                        {' · '}
                        {SCHEDULE_UI_STATUS_LABEL[status]}
                    </span>
                </p>

                <dl className="mt-2 divide-y pb-6">
                    <Row label="Classe">{className}</Row>
                    <Row label="Cours">{courseName}</Row>
                    <Row label="Horaire">
                        <span className="tabular-nums">
                            {formatTime(event.start, 'h')} – {formatTime(event.end, 'h')}
                        </span>
                    </Row>
                    {event.location && <Row label="Lieu">{event.location}</Row>}
                    {groupName && <Row label="Groupe">{groupName}</Row>}
                    {event.description && <Row label="Notes">{event.description}</Row>}
                </dl>
            </div>

            <div className="flex shrink-0 gap-2 px-5 pt-3 pb-6">
                <Button variant="outline" onClick={onClose} className="flex-1">
                    Fermer
                </Button>
                {canExport && (
                    <Button onClick={handleExport} disabled={isExporting} className="flex-1">
                        {isExporting && <Loader2 className="size-4 animate-spin" />}
                        Exporter en PDF
                    </Button>
                )}
            </div>
        </div>
    )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-4 py-3.5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right text-sm">{children}</dd>
        </div>
    )
}
