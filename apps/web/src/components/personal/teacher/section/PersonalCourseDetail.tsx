// src/components/personal/teacher/section/PersonalCourseDetail.tsx
// Fiche d'un cours : visuel complet, JSX en interne. L'écran fournit données et callbacks.
import type { ReactNode } from 'react'
import Link from 'next/link'

import {
    CourseInfoList,
    CourseInfoRow,
} from '@/components/personal/teacher/courses/CourseRows'
import { cn } from '@/lib/utils'
import type { GetCourseDetailDto } from '@/services/course'
import { rippleButtonClasses } from '@/components/ui/ripple-button'
import { ArrowLeft, ChevronDown, Settings } from 'lucide-react'

type Course = NonNullable<GetCourseDetailDto>

// ═══ STYLES ═════════════════════════════════════════════════════════════

type Props = {
    course: Course
    // Nombre de séances du cours : fourni par l'écran, qui porte la liste vivante
    // (créations / suppressions reflétées sans recharger la page).
    scheduleCount: number
    // Panneau « Séances planifiées » : rendu par l'écran (il détient l'état et les callbacks).
    schedules: ReactNode
    // Lien vers la liste des cours de la classe
    coursesHref: string
    // Clic sur « Modifier » (ouvre la sheet, état porté par l'écran)
    onEdit: () => void
    // Clic sur « Paramètres » (ouvre la sheet, état porté par l'écran)
    onSettings: () => void
}

export function PersonalCourseDetail({
    course,
    scheduleCount,
    schedules,
    coursesHref,
    onEdit,
    onSettings,
}: Props) {
    return (
        <main className="min-h-screen bg-background px-4 pt-4 pb-8 sm:px-6">
            <div className="mx-auto w-full max-w-2xl space-y-8">
                <header>
                    <div className="flex items-center justify-between gap-4">
                        <Link
                            href={coursesHref}
                            aria-label={`Retour à ${course.class.name}`}
                            className="inline-flex min-h-9 shrink-0 items-center text-foreground/50 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <ArrowLeft aria-hidden="true" className="size-4" />
                        </Link>

                        <div className="flex min-w-0 items-baseline gap-2">
                            <span className="truncate text-xl font-medium text-foreground/50">
                                {course.class.name}
                            </span>
                            <span className="text-xl text-foreground/30">·</span>
                            <h1 className="shrink-0 text-xl font-semibold text-foreground">
                                {course.name}
                            </h1>
                        </div>
                    </div>
                </header>

                <div className="space-y-6">
                    {/* Chiffres clés : lignes libellé / valeur séparées par des traits */}
                    <details className="group">
                        <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-4 border-b border-foreground/15 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                            <span className="text-foreground/70">Durée</span>
                            <span className="flex items-center gap-2 font-medium tabular-nums text-foreground">
                                {course.durationDone}h / {course.durationTotal}h
                                <ChevronDown
                                    aria-hidden="true"
                                    className="size-4 text-foreground/50 transition-transform group-open:rotate-180"
                                />
                            </span>
                        </summary>

                        <CourseInfoList>
                            <CourseInfoRow label="Crédits" value={course.credits} />
                            <CourseInfoRow
                                label="Étudiants"
                                value={course.class._count.studentEnrollments}
                            />
                            <CourseInfoRow label="Séances" value={scheduleCount} />
                        </CourseInfoList>
                    </details>

                    {course.description && (
                        <p className="border-l-2 border-primary pl-4 text-sm leading-relaxed text-foreground/80">
                            {course.description}
                        </p>
                    )}
                    {/* Modifier : en bas à droite, à la suite des infos */}
                    <div className="flex items-center justify-between">
                        <button
                            type="button"
                            onClick={onSettings}
                            className="flex cursor-pointer items-center gap-2 rounded-xs px-2 py-2 -ml-2 text-sm text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground"
                        >
                            <Settings aria-hidden="true" className="size-4" />
                            Paramètres
                        </button>

                        <button
                            type="button"
                            onClick={onEdit}
                            className="cursor-pointer rounded-xs border border-foreground/20 bg-foreground/[0.04] px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-foreground/35 hover:bg-foreground/[0.08]"
                        >
                            Modifier
                        </button>
                    </div>
                </div>

                {schedules}
            </div>
        </main>
    )
}