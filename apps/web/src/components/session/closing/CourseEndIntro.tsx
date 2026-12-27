// src/components/session/closing/CourseEndIntro.tsx
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCourseHoursSentence } from "./helpers/formatCourseHoursSentence";
import type { ClosingSchedule } from "./types";

interface CourseEndIntroProps {
  schedule: ClosingSchedule;
  onContinue: () => void;
}

/** Doit se comprendre d'un coup d'œil : le cours est terminé. */
export function CourseEndIntro({ schedule, onContinue }: CourseEndIntroProps) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 text-center">
        <div className="flex size-24 items-center justify-center rounded-full bg-foreground text-background">
          <Check className="size-12" strokeWidth={3} aria-hidden />
        </div>
        <h1 className="mt-8 text-4xl font-bold tracking-tight">Cours terminé</h1>
        {schedule.endedAutomatically && (
          <p className="mt-3 text-sm font-medium">Clôturé automatiquement. Les présences restent à valider.</p>
        )}
        <p className="mt-6 text-base">{schedule.courseName}</p>
        <p className="mt-1 text-base text-muted-foreground">{formatCourseHoursSentence(schedule)}</p>
      </div>
      <footer className="shrink-0 p-3">
        <Button className="h-12 w-full" onClick={onContinue}>
          Voir les présences
        </Button>
      </footer>
    </>
  );
}
