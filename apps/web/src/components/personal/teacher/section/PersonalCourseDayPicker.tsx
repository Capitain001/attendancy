// src/components/personal/teacher/section/PersonalCourseDayPicker.tsx
// Première étape de « Planifier une séance » depuis la fiche du cours : choisir le jour.
// Le formulaire de séance (TeacherPlanningEdit) n'a pas de champ date : le jour vient du
// calendrier, comme dans le planning perso. Ici, un calendrier dédié avant le formulaire.
import { format } from 'date-fns/format'
import { startOfDay } from 'date-fns/startOfDay'
import { fr } from 'date-fns/locale'

import { Calendar, type DayDecoration } from '@/components/ui/custom/calendar'

// Jour qui a déjà une séance de ce cours
const HAS_SCHEDULE_DECORATION: DayDecoration = { fillClassName: 'bg-primary/10' }

type Props = {
    // Jours ('yyyy-MM-dd') qui ont déjà une séance de ce cours
    scheduledDays: ReadonlySet<string>
    onSelect: (day: Date) => void
}

export function PersonalCourseDayPicker({ scheduledDays, onSelect }: Props) {
    // Jours passés désactivés : createScheduleAction refuse les créneaux écoulés.
    const today = startOfDay(new Date())

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-8 pb-6">
            <h2 className="text-xl font-medium">Nouvelle séance</h2>
            <p className="mt-1 mb-6 text-sm text-muted-foreground">Choisissez le jour de la séance.</p>

            {/* Aucun jour présélectionné : un clic = un jour choisi, on passe au formulaire */}
            <Calendar
                mode="single"
                onSelect={(day) => day && onSelect(day)}
                disabled={{ before: today }}
                dayDecoration={(date) =>
                    scheduledDays.has(format(date, 'yyyy-MM-dd')) ? HAS_SCHEDULE_DECORATION : undefined
                }
                locale={fr}
                todayLabel="Auj."
                classNames={{ root: 'w-full' }}
                className="mx-auto w-full p-0"
            />
        </div>
    )
}
