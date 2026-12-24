// src/components/session/closing/useOpenAtCourseEnd.ts
"use client";

import { useEffect } from "react";

// Une seule ouverture automatique par séance : sinon le retour arrière renverrait aussitôt sur la clôture.
const openedScheduleIds = new Set<string>();

/** Appelle `open` à l'heure de fin prévue, ou tout de suite si elle est passée. */
export function useOpenAtCourseEnd({
  enabled,
  scheduleId,
  endAt,
  open,
}: {
  enabled: boolean;
  scheduleId: string;
  endAt: Date;
  open: () => void;
}) {
  useEffect(() => {
    if (!enabled || openedScheduleIds.has(scheduleId)) return;
    const timer = setTimeout(() => {
      openedScheduleIds.add(scheduleId);
      open();
    }, Math.max(endAt.getTime() - Date.now(), 0));
    return () => clearTimeout(timer);
  }, [enabled, scheduleId, endAt, open]);
}
