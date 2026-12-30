// src/components/notification/NotificationSettings.tsx
"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCourseReminderPreference } from "@/hooks/data/notification/useCourseReminderPreference";
import { COURSE_REMINDER_CHOICES } from "@/services/notification/reminder.constants";
import { formatReminderDelay, fromOptionValue, toOptionValue } from "./course-reminder-preference.utils";

export function NotificationSettings() {
  const pathname = usePathname();
  const { delay, update, isPending } = useCourseReminderPreference();

  return (
    <div className="w-full px-4 py-2">
      <div className="flex items-center justify-between border-b border-border pb-2">
        <Link
          href={pathname.replace(/\/settings$/, "")}
          aria-label="Retour aux notifications"
          className="-ml-2 flex size-8 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="text-sm font-medium text-foreground">Paramètres</h1>
      </div>

      {delay !== undefined && (
        <label className="flex items-center justify-between gap-3 border-b border-border py-4">
          <span className="text-sm text-foreground">Rappel de cours</span>
          <select
            className="rounded-xs px-2 py-1 text-sm text-foreground"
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
      )}
    </div>
  );
}
