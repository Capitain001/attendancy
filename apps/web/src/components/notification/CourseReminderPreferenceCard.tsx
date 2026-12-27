"use client";

import { useCourseReminderPreference } from "@/hooks/data/notification/useCourseReminderPreference";
import { COURSE_REMINDER_CHOICES } from "../../services/notification/reminder.constants";
import { formatReminderDelay, fromOptionValue, toOptionValue } from "./course-reminder-preference.utils";

// Délai du rappel avant cours. Rien n'est affiché à qui n'a pas ce réglage.
export function CourseReminderPreferenceCard() {
  const { delay, update, isPending } = useCourseReminderPreference();
  if (delay === undefined) return null;

  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
      <span className="text-sm font-semibold">Rappel avant un cours</span>
      <select
        className="rounded-md border border-border bg-background px-2 py-1 text-sm"
        value={toOptionValue(delay)}
        disabled={isPending}
        onChange={(event) => update(fromOptionValue(event.target.value))}
      >
        {COURSE_REMINDER_CHOICES.map((choice) => (
          <option key={choice} value={toOptionValue(choice)}>
            {formatReminderDelay(choice)}
          </option>
        ))}
        <option value={toOptionValue(null)}>Désactivé</option>
      </select>
    </label>
  );
}
