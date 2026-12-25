// src/components/teacher/planning/utils.ts
import { differenceInMinutes } from "date-fns";
import type { ScheduleEvent } from "@/components/event-calendar";
import { getInitialCoursePlanningFormState, NO_TEACHER } from "@/components/planning/coursePlanning";
import type { CoursePlanningFormState } from "@/components/planning/types";
import type { PlanningResources } from "@attendancy/types";

export function formatDurationMinutes(minutes: number): string {
  if (minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h${mins.toString().padStart(2, "0")}`;
}

export function computeSlotDurationMinutes(slot: { start: Date; end: Date } | null): number {
  return slot ? differenceInMinutes(slot.end, slot.start) : 0;
}

export function resolveTeacherDialogDefaultForm(params: {
  event: ScheduleEvent | null;
  resources: NonNullable<PlanningResources>;
  teacherId?: string;
  // Dernier cours choisi dans cette classe (mémorisé côté client). Passé en paramètre pour que
  // la fonction reste pure : elle ne lit jamais le stockage elle-même.
  preferredCourseId?: string;
}): CoursePlanningFormState {
  const { event, resources, teacherId, preferredCourseId } = params;
  const base = getInitialCoursePlanningFormState(event);

  // Cours : celui de la séance (édition) > dernier cours choisi s'il existe dans cette classe
  // > premier de la liste. Le champ n'est vide que si la classe n'a aucun cours.
  const preferredIsAvailable =
    !!preferredCourseId && resources.courses.some((c) => c.id === preferredCourseId);
  const resolvedCourseId =
    base.courseId ||
    (preferredIsAvailable ? preferredCourseId : "") ||
    resources.courses[0]?.id ||
    "";
  const resolvedRoomId =
    base.roomId || (resources.rooms.length >= 1 ? resources.rooms[0].id : "");
  const selectedCourse = resolvedCourseId
    ? resources.courses.find((c) => c.id === resolvedCourseId)
    : undefined;
  const courseTeachers = selectedCourse?.teachers ?? [];
  const fallbackTeacherId =
    teacherId ??
    courseTeachers[0]?.id ??
    resources.courses[0]?.teachers[0]?.id ??
    NO_TEACHER;
  const resolvedTeacherId =
    base.teacherId && base.teacherId !== NO_TEACHER ? base.teacherId : fallbackTeacherId;

  return {
    ...base,
    courseId: resolvedCourseId,
    roomId: resolvedRoomId,
    teacherId: resolvedTeacherId,
  };
}

