// src/components/teacher/planning/TeacherPersonalPlanning.tsx
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns/format";
import { isSameDay } from "date-fns/isSameDay";
import { startOfDay } from "date-fns/startOfDay";
import { fr } from "date-fns/locale";
import { parseAsString, useQueryState } from "nuqs";

import { Calendar, type DayDecoration } from "@/components/ui/custom/calendar";
import type { ScheduleEvent } from "@/components/event-calendar";
import { usePlanningEvents } from "@/components/planning/hook/usePlanningEvents";
import { buildDraftEvent } from "@/components/planning/helpers/buildDraftEvent";
import { mapScheduleToEvent } from "@/components/planning/utils";
import type { GetSchedulesDto, PlanningResources } from "@attendancy/types";
import { usePlanningMonth } from "@/hooks/data/planning/use-planning-month";
import { readLastSelection, rememberClass } from "@/lib/planning/last-selection";
import { PerfProfiler } from "@/components/tools/perf/PerfProfiler";
import {
  planningResourcesQuery,
  planningSchedulesQuery,
} from "@/services/planning/queries";

import { PersonalPlanningDrawer } from "./ui/PersonalPlanningDrawer";
import { TeacherPlanningPreview } from "./ui/TeacherPlanningPreview";
import { TeacherPlanningEdit } from "./ui/TeacherPlanningEdit";

type Resources = NonNullable<PlanningResources>;

type DrawerView = { kind: "day" } | { kind: "session"; event: ScheduleEvent };

const EMPTY: GetSchedulesDto = []; // référence stable

// Référence stable utilisée pendant le chargement des ressources d'une classe.
// À ajuster si PlanningResources contient d'autres champs obligatoires.
const EMPTY_RESOURCES = { courses: [], rooms: [], groups: [] } as unknown as Resources;

const HAS_SCHEDULE_DECORATION: DayDecoration = {
  fillClassName: "bg-primary/10",
  ringClassName: " bg-chart-secondary",
};

/**
 * Planning d'un prof en organisation personnelle.
 * Calendrier (ui/custom/calendar) scopé par teacherId + drawer du jour avec switch aperçu/édition.
 * La classe active vit en état local ; l'URL (?classId=) est synchronisée via nuqs (replace,
 * shallow) : pas de rerender serveur côté web, et le routeur reste maître de l'URL côté
 * apps/teacher (historique par hash). Les ressources (cours, salles, groupes) sont chargées
 * par classe via TanStack Query.
 */
export function TeacherPersonalPlanning({
  classId,
  teacherId,
  classes = [],
}: {
  classId: string;
  teacherId?: string;
  classes?: Array<{ id: string; name: string }>;
}) {
  const queryClient = useQueryClient();
  const [activeClassId, setActiveClassId] = useState(classId);

  // Clé d'URL de la classe active. Via nuqs et non window.history : avec le routeur par hash
  // d'apps/teacher, un replaceState manuel efface « #/planning » (la route) et renvoie à l'accueil.
  const [classIdParam, setClassIdParam] = useQueryState(
    "classId",
    parseAsString.withOptions({ history: "replace", shallow: true }),
  );

  const [visibleMonth, setVisibleMonth] = usePlanningMonth();
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [view, setView] = useState<DrawerView>({ kind: "day" });

  // Les ressources suivent la classe de la séance ouverte, sinon la classe active.
  const resourcesClassId =
    view.kind === "session" ? view.event.meta.classId || activeClassId : activeClassId;

  const { data: resources, isPending: resourcesLoading } = useQuery(
    planningResourcesQuery(resourcesClassId),
  );

  const { data: monthSchedules = EMPTY } = useQuery({
    ...planningSchedulesQuery({ date: format(visibleMonth, "yyyy-MM-dd"), teacherId }),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

  const initialEvents = useMemo(
    () => monthSchedules.map(mapScheduleToEvent),
    [monthSchedules]
  );

  const getConflictResources = useCallback(
    () => queryClient.ensureQueryData(planningResourcesQuery(resourcesClassId)),
    [queryClient, resourcesClassId]
  );

  const { events, onEventAdd, onEventUpdate, onEventDelete } = usePlanningEvents({
    initialEvents,
    classId: activeClassId,
    getConflictResources,
  });

  const scheduledDays = useMemo(
    () => new Set(events.map((e) => format(e.start, "yyyy-MM-dd"))),
    [events]
  );

  const dayEvents = useMemo(
    () =>
      events
        .filter((e) => isSameDay(e.start, selectedDate))
        .sort((a, b) => a.start.getTime() - b.start.getTime()),
    [events, selectedDate]
  );

  const dayDecoration = useCallback(
    (date: Date) => (scheduledDays.has(format(date, "yyyy-MM-dd")) ? HAS_SCHEDULE_DECORATION : undefined),
    [scheduledDays]
  );

  const draft = useMemo(
    () =>
      resources
        ? buildDraftEvent(selectedDate, activeClassId, teacherId, resources, dayEvents)
        : null,
    [selectedDate, activeClassId, teacherId, resources, dayEvents]
  );

  const openDay = useCallback((date: Date) => {
    if (!date) return;
    setSelectedDate(startOfDay(date));
    setView({ kind: "day" });
    setDrawerOpen(true);
  }, []);

  const backToDay = useCallback(() => setView({ kind: "day" }), []);

  const handleClassChange = useCallback((nextClassId: string) => {
    setActiveClassId(nextClassId);
    setView((current) => {
      if (current.kind !== "session" || current.event.id) return current;

      return {
        kind: "session",
        event: {
          ...current.event,
          meta: {
            ...current.event.meta,
            classId: nextClassId,
            courseId: "",
            roomId: undefined,
            groupId: undefined,
          },
        },
      };
    });

    // Met à jour l'URL (?classId=) par le routeur : la route courante est conservée.
    void setClassIdParam(nextClassId);

    // Retenue pour la prochaine ouverture du planning.
    rememberClass(teacherId, nextClassId);
  }, [setClassIdParam, teacherId]);

  // Restaure la dernière classe quand l'URL n'en désigne aucune (premier affichage). Une classe
  // explicite dans l'URL (lien, rechargement) l'emporte toujours. Une seule fois par montage.
  const restoredClassRef = useRef(false);
  useEffect(() => {
    if (restoredClassRef.current) return;
    restoredClassRef.current = true;
    if (classIdParam) return;

    const stored = readLastSelection(teacherId).classId;
    if (stored && stored !== activeClassId && classes.some((c) => c.id === stored)) {
      handleClassChange(stored);
    }
  }, [classIdParam, teacherId, activeClassId, classes, handleClassChange]);

  const handleSave = useCallback(
    async (event: ScheduleEvent): Promise<boolean> => {
      const ok = event.id
        ? await onEventUpdate(event, "form")
        : await onEventAdd(event);
      if (ok) void queryClient.invalidateQueries({ queryKey: ["schedules"] });
      return ok;
    },
    [onEventAdd, onEventUpdate, queryClient]
  );

  const handleDelete = useCallback(
    async (id: string) => {
      if (await onEventDelete(id)) {
        backToDay();
        void queryClient.invalidateQueries({ queryKey: ["schedules"] });
      }
    },
    [onEventDelete, backToDay, queryClient]
  );

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      <div className="flex w-full flex-1 flex-col">
        <Calendar
          mode="single"
          required
          month={visibleMonth}
          onMonthChange={setVisibleMonth}
          selected={selectedDate}
          onSelect={openDay}
          dayDecoration={dayDecoration}
          locale={fr}
          todayLabel="Auj."
          classNames={{ root: "w-full" }}
          className="mx-auto h-145 gap-3 p-2"
        />

        
        <PersonalPlanningDrawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          title={format(selectedDate, "EEEE d MMMM", { locale: fr })}
          description="Séances du jour"
        >
          {view.kind === "day" ? (
            <TeacherPlanningPreview
              date={selectedDate}
              events={dayEvents}
              onSelect={(event) => setView({ kind: "session", event })}
              onAdd={draft ? () => setView({ kind: "session", event: draft }) : undefined}
            />
          ) : (
            <PerfProfiler id="planning:edit">
              <TeacherPlanningEdit
                key={view.event.id || "draft"}
                event={view.event}
                classId={resourcesClassId}
                onClassChange={handleClassChange}
                classes={classes}
                teacherId={teacherId}
                resources={resources ?? EMPTY_RESOURCES}
                resourcesLoading={resourcesLoading}
                onBack={backToDay}
                onSave={handleSave}
                onDelete={handleDelete}
              />
            </PerfProfiler>
          )}
        </PersonalPlanningDrawer>
      </div>
    </div>
  );
}