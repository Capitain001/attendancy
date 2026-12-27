// src/components/planning/helpers/buildDraftEvent.ts
import { addMinutes } from "date-fns/addMinutes";
import { isBefore } from "date-fns/isBefore";
import { isSameDay } from "date-fns/isSameDay";
import { startOfDay } from "date-fns/startOfDay";

import type { ScheduleStatus } from "@/generated/prisma/browser";
import type { ScheduleEvent } from "@/components/event-calendar/types";
import { DefaultStartHour, EndHour } from "@/components/event-calendar/constants";
import { NO_TEACHER } from "@/components/planning/types";
import { reservesResources } from "@/services/planning/policy";
import type { PlanningResources } from "@attendancy/types";

type Resources = NonNullable<PlanningResources>;

const DRAFT_DURATION_MINUTES = 60;
const SLOT_STEP_MINUTES = 15;
// La grille du formulaire s'arrête à 23:45 (cf. buildTimeOptions) : 24:00 serait le lendemain.
const MAX_DAY_END_MINUTES = Math.min(EndHour * 60, 23 * 60 + 45);

function snapUpToStep(minutes: number): number {
  return Math.ceil(minutes / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
}

function toDayMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Cherche le premier créneau libre d'une heure à partir de `fromMinutes`
 * qui tient avant `MAX_DAY_END_MINUTES`, parmi des intervalles triés par début.
 */
function findFirstFreeStart(
  fromMinutes: number,
  intervals: Array<{ start: number; end: number }>
): number | null {
  let cursor = fromMinutes;
  for (const { start, end } of intervals) {
    if (end <= cursor) continue;
    if (start - cursor >= DRAFT_DURATION_MINUTES) {
      return cursor + DRAFT_DURATION_MINUTES <= MAX_DAY_END_MINUTES ? cursor : null;
    }
    cursor = Math.max(cursor, snapUpToStep(end));
    if (cursor + DRAFT_DURATION_MINUTES > MAX_DAY_END_MINUTES) return null;
  }
  return cursor + DRAFT_DURATION_MINUTES <= MAX_DAY_END_MINUTES ? cursor : null;
}

/**
 * Construit le brouillon d'une nouvelle séance d'une heure pour le jour donné :
 * - null si le jour est passé ou s'il ne reste plus de créneau d'une heure avant 23:45 ;
 * - début à DefaultStartHour, ou à l'heure pleine suivante si le jour est aujourd'hui et qu'il est plus tard ;
 * - repoussé après la dernière séance active (hors CANCELED/MISSED) si le créneau tient dans la journée ;
 * - sinon premier trou libre d'une heure à partir de ce début, ou repli sur le début de base
 *   pour ne jamais masquer le bouton d'ajout à cause d'une séance tardive ;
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

  const baseStartMinutes =
    (isSameDay(day, now)
      ? Math.max(DefaultStartHour, now.getHours() + 1)
      : DefaultStartHour) * 60;

  if (baseStartMinutes + DRAFT_DURATION_MINUTES > MAX_DAY_END_MINUTES) return null;

  // Seules les séances qui réservent des ressources (exclut CANCELED / MISSED) décalent le brouillon.
  const activeIntervals = existingEvents
    .filter((e) => reservesResources((e.meta.status ?? "PENDING") as ScheduleStatus))
    .map((e) => {
      const start = toDayMinutes(new Date(e.start));
      const end = toDayMinutes(new Date(e.end));
      return { start, end: end > start ? end : MAX_DAY_END_MINUTES };
    })
    .sort((a, b) => a.start - b.start);

  let startMinutes = baseStartMinutes;

  if (activeIntervals.length > 0) {
    const maxEnd = Math.max(...activeIntervals.map((interval) => snapUpToStep(interval.end)));
    const afterLast = Math.max(baseStartMinutes, maxEnd);

    if (afterLast + DRAFT_DURATION_MINUTES <= MAX_DAY_END_MINUTES) {
      startMinutes = afterLast;
    } else {
      startMinutes = findFirstFreeStart(baseStartMinutes, activeIntervals) ?? baseStartMinutes;
    }
  }

  const start = addMinutes(startOfDay(day), startMinutes);
  return {
    id: "",
    title: "",
    start,
    end: addMinutes(start, DRAFT_DURATION_MINUTES),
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
