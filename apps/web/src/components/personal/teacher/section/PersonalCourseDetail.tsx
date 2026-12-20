// src/components/personal/teacher/section/PersonalCourseDetail.tsx
// Fiche d'un cours : visuel complet, JSX en interne. L'écran fournit données et callbacks.
import Link from 'next/link'
import { Calendar } from 'lucide-react'

import {
    CourseInfoList,
    CourseInfoRow,
} from '@/components/personal/teacher/courses/CourseRows'
import { DeletePCourseModal } from '@/components/personal/teacher/courses/DeletePCourseModal'
import { cn, formatDate, formatTime } from '@/lib/utils'
import type { GetCourseDetailDto } from '@/services/course'
import { rippleButtonClasses } from '@/components/ui/ripple-button'

type Course = NonNullable<GetCourseDetailDto>

// ═══ STYLES ═════════════════════════════════════════════════════════════

// Panneau : en-tête teinté + corps sur fond de page.
const panel = 'overflow-hidden rounded-xs border border-foreground/15'
const panelHeader = 'flex items-center gap-2 bg-foreground/[0.04] px-4 py-3'
const panelTitle = 'text-xs font-semibold uppercase tracking-wider text-foreground/75'

// Nombre max de séances listées : le reste est résumé en une ligne.
const MAX_SCHEDULES = 5

type Props = {
    course: Course
    // Lien vers la liste des cours de la classe
    coursesHref: string
    // Clic sur « Modifier » (ouvre la sheet, état porté par l'écran)
    onEdit: () => void
    // Suppression, confirmée dans la modale
    onRemove: () => Promise<void>
}

export function PersonalCourseDetail({ course, coursesHref, onEdit, onRemove }: Props) {
    const visibleSchedules = course.schedules.slice(0, MAX_SCHEDULES)
    const hiddenSchedules = course.schedules.length - visibleSchedules.length

    return (
        <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
            <div className="mx-auto w-full max-w-2xl space-y-8">
                <header className="space-y-4">
                    {/* Contexte : classe (lien vers la liste des cours), semestre */}
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground/70">
                        <Link
                            href={coursesHref}
                            className="font-medium text-foreground underline-offset-4 transition-colors hover:underline"
                        >
                            {course.class.name}
                        </Link>
                        {course.term?.name && <span>{course.term.name}</span>}
                    </p>

                    <div className="flex items-start justify-between gap-4">
                        <h1 className="min-w-0 text-2xl font-semibold tracking-tight text-foreground">
                            {course.name}
                        </h1>
                    </div>
                </header>

                <div className="space-y-6">
                    {/* Chiffres clés : lignes libellé / valeur séparées par des traits */}
                    <CourseInfoList>
                        <CourseInfoRow label="Étudiants" value={course.class._count.studentEnrollments} />
                        <CourseInfoRow label="Crédits" value={course.credits} />
                        <CourseInfoRow
                            label="Durée"
                            value={`${course.durationDone}h / ${course.durationTotal}h`}
                        />
                        <CourseInfoRow label="Séances" value={course.schedules.length} />
                    </CourseInfoList>

                    {course.description && (
                        <p className="border-l-2 border-primary pl-4 text-sm leading-relaxed text-foreground/80">
                            {course.description}
                        </p>
                    )}
                    {/* Modifier : en bas à droite, à la suite des infos */}
                    <div className="flex justify-end">
                        <button
                            type="button"
                            onClick={onEdit}
                            className={cn(rippleButtonClasses, "py-2 rounded-xs")}
                        >
                            Modifier
                        </button>
                    </div>
                </div>


                <section className={panel}>
                    <div className={panelHeader}>
                        <Calendar aria-hidden="true" className="size-4 text-primary" />
                        <h2 className={panelTitle}>Séances planifiées</h2>
                    </div>
                    {course.schedules.length === 0 ? (
                        <p className="p-4 text-sm text-foreground/60">Aucune séance planifiée.</p>
                    ) : (
                        <ul className="divide-y divide-foreground/10">
                            {visibleSchedules.map((schedule) => (
                                <li key={schedule.id} className="flex items-center gap-3 px-4 py-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-medium capitalize">
                                            {formatDate(schedule.startTime, 'EEE d MMM')}
                                        </p>
                                        <p className="text-xs text-foreground/60">
                                            {formatTime(schedule.startTime, 'h')} –{' '}
                                            {formatTime(schedule.endTime, 'h')}
                                            {` · ${schedule.room.name}`}
                                        </p>
                                    </div>
                                    {/* Statut brut : à traduire si les valeurs de l'enum sont en anglais */}
                                    <span className="shrink-0 rounded-sm bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-foreground/70">
                                        {schedule.status}
                                    </span>
                                </li>
                            ))}
                            {hiddenSchedules > 0 && (
                                <li className="px-4 py-3 text-xs text-foreground/60">
                                    + {hiddenSchedules} autre{hiddenSchedules > 1 ? 's' : ''} séance
                                    {hiddenSchedules > 1 ? 's' : ''}
                                </li>
                            )}
                        </ul>
                    )}
                </section>

                {/* Suppression : en bas, séparée du contenu, action secondaire et discrète */}
                <section className="flex flex-col gap-3 rounded-xs border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="grid gap-0.5">
                        <h2 className="text-sm font-semibold">Supprimer ce cours</h2>
                        <p className="text-xs text-foreground/70">
                            Le cours et ses séances seront retirés de la classe.
                        </p>
                    </div>
                    <DeletePCourseModal courseName={course.name} action={onRemove} />
                </section>
            </div>
        </main>
    )
}