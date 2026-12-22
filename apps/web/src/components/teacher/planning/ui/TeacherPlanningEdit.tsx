// src/components/teacher/planning/ui/TeacherPlanningEdit.tsx
import { useMemo, type ReactNode } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { AlertTriangle, ChevronLeft, Loader2 } from "lucide-react";

import type { ScheduleEvent } from "@/components/event-calendar";
import { NO_GROUP } from "@/components/planning/coursePlanning";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { PlanningResources } from "@/services/planning";
import { isScheduleEditable } from "@/services/planning/policy";
import {
  resolveScheduleUiStatus,
  SCHEDULE_UI_STATUS_LABEL,
  type ScheduleUiStatus,
} from "@/services/schedule/policy";
import { useTeacherPlanningAvailability, useTeacherPlanningForm, TIME_OPTIONS } from "@/hooks/data/planning/teacher";
import { formatDurationMinutes } from "../utils";

const STATUS_TEXT_CLASS: Record<ScheduleUiStatus, string> = {
  PENDING: "text-amber-600 dark:text-amber-400",
  ONGOING: "text-green-600 dark:text-green-400",
  COMPLETED: "text-emerald-600 dark:text-emerald-400",
  CANCELED: "text-red-600 dark:text-red-400",
  MISSED: "text-orange-600 dark:text-orange-400",
};

export interface TeacherPlanningEditProps {
  event: ScheduleEvent; // id vide = création
  classId: string;
  onClassChange?: (classId: string) => void;
  classes?: Array<{ id: string; name: string }>;
  teacherId?: string;
  resources: NonNullable<PlanningResources>;
  /** Ressources de la classe en cours de chargement (changement de classe). */
  resourcesLoading?: boolean;
  onBack: () => void; // retour à la liste du jour (appelé aussi après save/delete par le hook)
  onSave: (event: ScheduleEvent) => void | Promise<void>;
  onDelete: (eventId: string) => void | Promise<void>;
  className?: string;
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm">{children}</dd>
    </div>
  );
}

export function TeacherPlanningEdit({
  event,
  classId,
  onClassChange,
  classes = [],
  teacherId,
  resources,
  resourcesLoading = false,
  onBack,
  onSave,
  onDelete,
  className,
}: TeacherPlanningEditProps) {
  const isCreation = !event.id;
  const scheduleEditable =
    isCreation ||
    isScheduleEditable({
      status: (event.meta.status ?? "PENDING") as any,
      isLocked: Boolean(event.meta.isLocked),
      start: event.start,
      end: event.end,
    });

  const {
    form, setForm, error, saving, canceling, deleting, isBusy, durationMinutes,
    filteredEndTimeOptions, selectedCourseName, selectedRoomName, selectedGroupName,
    handleStartTimeChange, handleEndTimeChange, handleCourseChange,
    handleSubmit, handleCancelSchedule, handleRemove,
  } = useTeacherPlanningForm({
    event,
    isOpen: true,
    classId,
    teacherId,
    resources,
    onClose: onBack,
    onSave,
    onDelete,
  });

  const { isChecking, isRoomAvailable, isTeacherAvailable, isClassAvailable, isGroupAvailable } =
    useTeacherPlanningAvailability({
      form,
      classId,
      resources,
      event,
      enabled: scheduleEditable && !resourcesLoading,
    });

  // Conflit sur le créneau CHOISI : salle sélectionnée, prof, classe et groupe sélectionné.
  // On n'utilise pas `hasConflict` du hook : il agrège TOUTES les salles et tous les profs des
  // ressources, donc une autre salle occupée afficherait l'alerte (et bloquerait l'envoi) à tort.
  // Sans résultat de vérification, chaque `is…Available` renvoie true : pas de faux blocage.
  const conflictTeacherId = teacherId ?? event.meta.teacherId;
  const slotConflict =
    !isRoomAvailable(form.roomId) ||
    !isTeacherAvailable(conflictTeacherId) ||
    !isClassAvailable(classId) ||
    (form.groupId !== NO_GROUP && !isGroupAvailable(form.groupId));

  const uiStatus = useMemo<ScheduleUiStatus>(
    () =>
      resolveScheduleUiStatus(
        {
          status: form.status ?? event.meta.status ?? "PENDING",
          startTime: event.start,
          endTime: event.end,
        },
        new Date()
      ),
    [event, form.status]
  );

  const hasCourses = resources.courses.length > 0;
  const hasRooms = resources.rooms.length > 0;
  const canSubmit = hasCourses && hasRooms && !resourcesLoading;

  // Envoi impossible tant que la disponibilité n'est pas connue (vérification en cours) ou
  // que le créneau est en conflit : le serveur refuserait de toute façon, autant l'éviter.
  const submitDisabled = isBusy || !form.courseId || !canSubmit || isChecking || slotConflict;

  const currentClassName = useMemo(() => {
    return classes.find((c) => c.id === classId)?.name ?? "Classe";
  }, [classes, classId]);

  const title = isCreation ? "Nouvelle séance" : scheduleEditable ? "Modifier la séance" : "Détails de la séance";

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
        {/* En-tête */}
{/* En-tête */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={onBack}
              aria-label="Retour"
              className="-ml-2 size-8 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="size-5" />
            </Button>

            <h2 className="min-w-0 truncate text-right text-xl font-medium">{title}</h2>
          </div>

          <p className="text-center mt-4 text-sm capitalize text-muted-foreground">
            {format(form.startDate, "EEEE d MMMM", { locale: fr })}
            {durationMinutes > 0 && (
              <span className="normal-case tabular-nums"> · {formatDurationMinutes(durationMinutes)}</span>
            )}
            {!isCreation && (
              <span className={cn("normal-case", STATUS_TEXT_CLASS[uiStatus])}>
                {" "}· {SCHEDULE_UI_STATUS_LABEL[uiStatus]}
              </span>
            )}
          </p>
        </div>

        <div className="mt-2 pb-6">
          {!scheduleEditable ? (
            <dl className="divide-y">
              {classes.length > 0 && <Row label="Classe">{currentClassName}</Row>}
              <Row label="Cours">{selectedCourseName}</Row>
              <Row label="Horaire">
                <span className="tabular-nums">{form.startTime} – {form.endTime}</span>
              </Row>
              {selectedRoomName && <Row label="Lieu">{selectedRoomName}</Row>}
              {selectedGroupName && <Row label="Groupe">{selectedGroupName}</Row>}
              {form.notes && (
                <div className="py-3.5">
                  <dt className="text-sm text-muted-foreground">Notes</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm">{form.notes}</dd>
                </div>
              )}
            </dl>
          ) : (
            <div className="space-y-5">
              {/* Sélecteur de classe : toujours accessible, même si la classe n'a pas de cours */}
              {classes.length > 1 && isCreation && onClassChange && (
                <Field label="Classe">
                  <Select value={classId} onValueChange={onClassChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choisir une classe" />
                    </SelectTrigger>
                    <SelectContent>
                      {classes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              <Field label="Cours">
                <Select
                  value={form.courseId}
                  onValueChange={handleCourseChange}
                  disabled={!hasCourses || resourcesLoading}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue
                      placeholder={
                        resourcesLoading
                          ? "Chargement…"
                          : hasCourses
                            ? "Sélectionner un cours"
                            : "Aucun cours dans cette classe"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {resources.courses.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!hasCourses && !resourcesLoading && (
                  <p className="text-xs text-muted-foreground">
                    Créez d'abord un cours dans cette classe, ou changez de classe.
                  </p>
                )}
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Début">
                  <Select value={form.startTime} onValueChange={handleStartTimeChange}>
                    <SelectTrigger className="w-full tabular-nums">
                      <SelectValue placeholder="Début" />
                    </SelectTrigger>
                    <SelectContent>
                      {TIME_OPTIONS.map((t) => (
                        <SelectItem key={t.value} value={t.value} className="tabular-nums">
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Fin">
                  <Select value={form.endTime} onValueChange={handleEndTimeChange}>
                    <SelectTrigger className="w-full tabular-nums">
                      <SelectValue placeholder="Fin" />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredEndTimeOptions.map((t) => (
                        <SelectItem key={t.value} value={t.value} className="tabular-nums">
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              {/* Masqué uniquement s'il n'y a qu'une seule salle (sélection implicite) */}
              {resources.rooms.length !== 1 && (
                <Field label="Salle">
                  <Select
                    value={form.roomId}
                    onValueChange={(v) => setForm((p) => ({ ...p, roomId: v }))}
                    disabled={!hasRooms || resourcesLoading}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue
                        placeholder={
                          resourcesLoading
                            ? "Chargement…"
                            : hasRooms
                              ? "Choisir une salle"
                              : "Aucune salle disponible"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {resources.rooms.map((room) => (
                        <SelectItem key={room.id} value={room.id}>
                          {isRoomAvailable(room.id) ? room.name : `${room.name} (occupée)`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              {resources.groups.length > 0 && (
                <Field label="Groupe">
                  <Select value={form.groupId} onValueChange={(v) => setForm((p) => ({ ...p, groupId: v }))}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Toute la classe" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_GROUP}>Toute la classe</SelectItem>
                      {resources.groups.map((g) => (
                        <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              <Field label={<>Notes <span className="opacity-70">(optionnel)</span></>}>
                <Textarea
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  rows={3}
                  placeholder="Consigne, chapitre abordé, matériel..."
                  className="resize-none border-dashed border-border/80 bg-transparent text-sm shadow-none focus-visible:border-border/90 min-h-32"
                />
              </Field>

              {slotConflict && !isChecking && (
                <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>
                    Un conflit de disponibilité est détecté sur ce créneau. Choisissez un autre horaire
                    pour continuer.
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div role="alert" className="mt-4 rounded-md bg-destructive/15 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="shrink-0 px-5 pt-3 pb-6">
        {!scheduleEditable ? (
          <Button variant="outline" onClick={onBack} className="w-full">
            Fermer
          </Button>
        ) : isCreation ? (
          <Button
            onClick={handleSubmit}
            disabled={submitDisabled}
            className="w-full"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Créer la séance
          </Button>
        ) : (
          <div className="space-y-2.5">
            <Button
              onClick={handleSubmit}
              disabled={submitDisabled}
              className="w-full"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              Enregistrer les modifications
            </Button>

            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCancelSchedule}
                disabled={isBusy}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                {canceling ? <Loader2 className="size-3.5 animate-spin" /> : "Annuler la séance"}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRemove}
                disabled={isBusy}
                className="text-xs text-destructive/70 hover:bg-destructive/5 hover:text-destructive"
              >
                {deleting ? <Loader2 className="size-3.5 animate-spin" /> : "Supprimer"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}