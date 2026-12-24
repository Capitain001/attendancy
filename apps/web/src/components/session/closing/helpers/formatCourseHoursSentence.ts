// src/components/session/closing/helpers/formatCourseHoursSentence.ts
import { format } from "date-fns";
import type { ClosingSchedule } from "../types";

const HOUR_FORMAT = "H 'h' mm";

/** « de 8 h 12 à 10 h 00 » : démarrage réel (sinon prévu), puis fin prévue. */
export function formatCourseHoursSentence({ startTime, endTime, checkIn }: ClosingSchedule): string {
  return `de ${format(new Date(checkIn ?? startTime), HOUR_FORMAT)} à ${format(new Date(endTime), HOUR_FORMAT)}`;
}
