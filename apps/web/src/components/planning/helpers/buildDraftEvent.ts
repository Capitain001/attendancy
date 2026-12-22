// src/components/planning/helpers/buildDraftEvent.ts
import { addHours } from "date-fns/addHours";
import { isBefore } from "date-fns/isBefore";
import { isSameDay } from "date-fns/isSameDay";
import { setHours } from "date-fns/setHours";
import { setMinutes } from "date-fns/setMinutes";
import { startOfDay } from "date-fns/startOfDay";

import type { ScheduleEvent } from "@/components/event-calendar/types";
import { DefaultStartHour, EndHour } from "@/components/event-calendar/constants";
import { NO_TEACHER } from "@/components/planning/types";
import type { PlanningResources } from "@attendancy/types";

type Resources = NonNullable<PlanningResources>;

/**
 * Construit le brouillon d'une nouvelle séance d'une heure pour le jour donné :
 * - null si le jour est passé ou si le début + 1 h dépasse l'heure de fin de grille ;
 * - début à DefaultStartHour, ou à l'heure pleine suivante si le jour est aujourd'hui et qu'il est plus tard ;
 * - repoussé à la fin de la dernière séance du jour si elle finit après ce début ;
 * - cours et salle présélectionnés quand il n'y en a qu'un.
 */
export function buildDraftEvent(
  day: Date,
  classId: string,
  teacherId: string | undefined,
  resources: Resources,
  existingEventsOrNow?: ScheduleEvent[] | Date,
  maybeNow?: Date
): ScheduleEvent | null {
  const existingEvents: ScheduleEvent[] = Array.isArray(existingEventsOrNow) ? existingEventsOrNow : [];
  const now: Date = existingEventsOrNow instanceof Date ? existingEventsOrNow : (maybeNow ?? new Date());

  if (isBefore(day, startOfDay(now))) return null;

  let startMinutes = (isSameDay(day, now)
    ? Math.max(DefaultStartHour, now.getHours() + 1)
    : DefaultStartHour) * 60;

  if (existingEvents.length > 0) {
    // Calcul de la fin maximale parmi les séances du jour
    for (const e of existingEvents) {
      const eEnd = new Date(e.end);
      const minutesEnd = eEnd.getHours() * 60 + eEnd.getMinutes();
      if (minutesEnd > startMinutes) {
        startMinutes = minutesEnd;
      }
    }
  }

  const startHour = Math.floor(startMinutes / 60);
  const startMinute = startMinutes % 60;

  if (startHour + 1 > EndHour) return null;

  const start = setMinutes(setHours(startOfDay(day), startHour), startMinute);
  return {
    id: "",
    title: "",
    start,
    end: addHours(start, 1),
    meta: {
      classId,
      courseId: resources.courses.length === 1 ? resources.courses[0].id : "",
      teacherId: teacherId ?? NO_TEACHER,
      roomId: resources.rooms.length === 1 ? resources.rooms[0].id : undefined,
      groupId: undefined,
      status: "PENDING",
      confirmed: false,
      isLocked: false,
    },
  };
}
