// src/components/personal/teacher/screen/PersonalCourseDetailScreen.tsx
// Écran : fiche du cours + sheet de paramètres + planification des séances. La page (serveur)
// fournit les données et les server actions ; l'écran garde l'état d'ouverture des panneaux
// et la liste vivante des séances.
'use client'

import { useCallback, useMemo, useState } from 'react'
import { format } from 'date-fns/format'
import { isSameDay } from 'date-fns/isSameDay'

import { usePlanningEvents } from '@/components/planning/hook/usePlanningEvents'
import { mapScheduleToEvent } from '@/components/planning/utils'
import { PersonalCourseDayPicker } from '@/components/personal/teacher/section/PersonalCourseDayPicker'
import { PersonalCourseDetail } from '@/components/personal/teacher/section/PersonalCourseDetail'
import type {
    CourseFormValues,
    UpdateCourseResult,
} from '@/components/personal/teacher/section/PersonalCourseEditSheet'
import { PersonalCourseSchedules } from '@/components/personal/teacher/section/PersonalCourseSchedules'
import { PersonalCourseSettingsSheet } from '@/components/personal/teacher/section/PersonalCourseSettingsSheet'
import type { ScheduleEvent } from '@/components/event-calendar'
import { buildDraftEvent } from '@/components/planning/helpers/buildDraftEvent'
import { PersonalPlanningDrawer } from '@/components/teacher/planning/ui/PersonalPlanningDrawer'
import { TeacherPlanningEdit } from '@/components/teacher/planning/ui/TeacherPlanningEdit'
import { ERRORS } from '@/config'
import { PersonalCourseSessionView } from '@/components/personal/teacher/section/PersonalCourseSessionView'
import { isScheduleEditable } from '@/services/planning/policy'
import { PerfProfiler } from '@/components/tools/perf/PerfProfiler'
import { toast } from '@/lib/toast/custom-toast'
import type { GetCourseDetailDto } from '@/services/course'
import type { PlanningResources, ScheduleRow } from '@/services/planning'

type Resources = NonNullable<PlanningResources>

// Contenu du drawer : d'abord le choix du jour (création), puis le formulaire de séance
// (création avec un brouillon, ou édition d'une séance existante).
type DrawerView = { kind: 'day' } | { kind: 'session'; event: ScheduleEvent }

interface PersonalCourseDetailScreenProps {
    course: NonNullable<GetCourseDetailDto>
    coursesHref: string
    // Planning complet de la classe (lien « autres séances »)
    planningHref: string
    evaluationsHref: string
    // Séances du cours, lecture riche (prof, groupe, verrou, notes...)
    schedules: ScheduleRow[]
    // Ressources de la classe, déjà filtrées sur ce cours ; null = planification désactivée
    resources: Resources | null
    teacherId: string | null
    // Server actions de la page : elles connaissent le cours (params) et l'org (token).
    onUpdate: (values: CourseFormValues) => Promise<UpdateCourseResult>
    onRemove: () => Promise<void>
}

export function PersonalCourseDetailScreen({
    course,
    coursesHref,
    planningHref,
    evaluationsHref,
    schedules,
    resources,
    teacherId,
    onUpdate,
    onRemove,
}: PersonalCourseDetailScreenProps) {

    const [isSettingsOpen, setIsSettingsOpen] = useState(false)
    const [isDrawerOpen, setIsDrawerOpen] = useState(false)
    const [view, setView] = useState<DrawerView>({ kind: 'day' })

    const handleSaved = () => {
        setIsSettingsOpen(false)
        toast.success(ERRORS.UI.FEEDBACK.course.status.update, 'feedback-status')

    }

    // ── Séances ──────────────────────────────────────────────────────────

    // Planifier suppose un prof et des ressources (cours, salle) : sinon, lecture seule.
    const canPlan = Boolean(resources && teacherId)

    // Référence stable : usePlanningEvents resynchronise son état quand elle change.
    const initialEvents = useMemo(() => schedules.map(mapScheduleToEvent), [schedules])

    // Conflit détecté à l'enregistrement : le toast a besoin des noms (cours, salles, groupes).
    const getConflictResources = useCallback(async () => resources, [resources])

    // Même logique que le planning perso : création / modification / suppression,
    // contrôle des conflits, toast d'annulation.
    const { events, onEventAdd, onEventUpdate, onEventDelete } = usePlanningEvents({
        initialEvents,
        classId: course.classId,
        getConflictResources,
    })

    // Les créations sont ajoutées en fin de liste : on retrie pour l'affichage.
    const sortedEvents = useMemo(
        () => [...events].sort((a, b) => a.start.getTime() - b.start.getTime()),
        [events],
    )

    const scheduledDays = useMemo(
        () => new Set(sortedEvents.map((e) => format(e.start, 'yyyy-MM-dd'))),
        [sortedEvents],
    )

    const openDayPicker = () => {
        setView({ kind: 'day' })
        setIsDrawerOpen(true)
    }

    const openSession = (event: ScheduleEvent) => {
        setView({ kind: 'session', event })
        setIsDrawerOpen(true)
    }

    // Jour choisi → brouillon placé après les séances déjà prévues ce jour-là.
    const handlePickDay = (day: Date) => {
        if (!resources) return
        const dayEvents = sortedEvents.filter((e) => isSameDay(e.start, day))
        const draft = buildDraftEvent(day, course.classId, teacherId ?? undefined, resources, dayEvents)

        // Aucun créneau restant ce jour-là (journée pleine ou terminée)
        if (!draft) {
            toast.error('Aucun créneau disponible ce jour-là.', 'course-schedule-draft')
            return
        }
        setView({ kind: 'session', event: draft })
    }

    const handleSave = async (event: ScheduleEvent): Promise<boolean> => {
        return event.id ? onEventUpdate(event, 'form') : onEventAdd(event)
    }

    // Le formulaire referme le drawer lui-même (onBack) après un enregistrement.
    const handleDelete = async (id: string) => {
        if (await onEventDelete(id)) setIsDrawerOpen(false)
    }

    return (
        <>
            <PersonalCourseDetail
                course={course}
                scheduleCount={events.length}
                schedules={
                    <PersonalCourseSchedules
                        events={sortedEvents}
                        planningHref={planningHref}
                        onAdd={canPlan ? openDayPicker : undefined}
                        onSelect={canPlan ? openSession : undefined}
                    />
                }
                coursesHref={coursesHref}
                evaluationsHref={evaluationsHref}
                onSettings={() => setIsSettingsOpen(true)}
            />

            <PersonalCourseSettingsSheet
                course={course}
                onSubmit={onUpdate}
                onSaved={handleSaved}
                open={isSettingsOpen}
                onOpenChange={setIsSettingsOpen}
                onRemove={onRemove}
            />

            {resources && (
                <PersonalPlanningDrawer
                    open={isDrawerOpen}
                    onOpenChange={setIsDrawerOpen}
                    title="Séance du cours"
                    description={course.name}
                >
                    {view.kind === 'day' ? (
                        <PersonalCourseDayPicker scheduledDays={scheduledDays} onSelect={handlePickDay} />
                    ) : view.event.id && !isScheduleEditable({
                        status: view.event.meta.status ?? 'PENDING',
                        isLocked: Boolean(view.event.meta.isLocked),
                        start: view.event.start,
                        end: view.event.end,
                    }) ? (
                        <PersonalCourseSessionView
                            event={view.event}
                            className={course.class.name}
                            courseName={course.name}
                            groupName={resources.groups.find((g) => g.id === view.event.meta.groupId)?.name}
                            onClose={() => setIsDrawerOpen(false)}
                        />
                    ) : (
                        // La classe est fixée (une seule entrée) : pas de sélecteur de classe.
                        <PerfProfiler id="planning:edit">
                            <TeacherPlanningEdit
                                hideBack
                                key={view.event.id || 'draft'}
                                event={view.event}
                                classId={course.classId}
                                classes={[{ id: course.classId, name: course.class.name }]}
                                teacherId={teacherId ?? undefined}
                                resources={resources}
                                onBack={() => setIsDrawerOpen(false)}
                                onSave={handleSave}
                                onDelete={handleDelete}
                            />
                        </PerfProfiler>
                    )}
                </PersonalPlanningDrawer>
            )}
        </>
    )
}
