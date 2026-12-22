// src/components/session/attendance-list/AttendanceEmptyState.tsx
import { Clock } from "lucide-react";

export function AttendanceEmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <Clock className="mb-4 size-10 stroke-[1.75] text-muted-foreground/75" />
      <p className="text-base font-medium text-foreground/90">Aucun scan détecté</p>
      <p className="mt-1.5 max-w-[260px] text-sm leading-relaxed text-foreground/60">
        Les étudiants apparaîtront ici dès qu&apos;ils auront scanné le QR Code.
      </p>
    </div>
  );
}