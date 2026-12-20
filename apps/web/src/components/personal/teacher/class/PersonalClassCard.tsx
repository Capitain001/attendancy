// src/components/personal/teacher/class/PersonalClassCard.tsx
//apps\web\src\components\personal\teacher\class\PersonalClassCard.tsx
import { Archive, ChevronDown, Pencil } from "lucide-react";
import { updateClassFormAction, removeClassFormAction } from "@/services/class/form";
import type { GetPersonalClassesDto } from "@/features/personal/services/class";
import { PersonalClassSummaryCard } from "./PersonalClassSummaryCard";

type PersonalClassCardProps = {
  class_: Pick<GetPersonalClassesDto[number], "id" | "name" | "_count">;
  href: string;
};

const optionButton =
  "flex w-full items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-foreground/[0.06] hover:text-foreground";

// Pas de `display` ici : il rendrait le popover toujours visible.
const modal =
  "m-auto w-[min(90vw,24rem)] rounded-md border border-foreground/15 bg-background p-0 text-foreground backdrop:bg-foreground/30";

const cancelButton =
  "h-9 rounded-md px-3 text-xs font-medium text-foreground/80 hover:text-foreground";

// Options web (renommer / archiver) : dépendent des Server Actions, donc hors du composant
// partagé. Rendu côté serveur puis passé à l'écran partagé via `actionsById`.
export function PersonalClassCardOptions({
  class_,
}: {
  class_: Pick<GetPersonalClassesDto[number], "id" | "name">;
}) {
  const renameId = `rename-${class_.id}`;
  const archiveId = `archive-${class_.id}`;

  return (
    <>
      {/* Zone options : dépliable pour éviter les clics involontaires */}
      <details className="group border-t border-foreground/20">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-xs text-foreground/80 transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
          <span className="font-medium">Options</span>
          <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid grid-cols-2 divide-x divide-foreground/20 border-t border-foreground/20">
          <button type="button" popoverTarget={renameId} className={optionButton}>
            <Pencil aria-hidden="true" className="size-3.5" />
            Renommer
          </button>
          <button type="button" popoverTarget={archiveId} className={`${optionButton} hover:!text-destructive`}>
            <Archive aria-hidden="true" className="size-3.5" />
            Archiver
          </button>
        </div>
      </details>

      {/* Modal : renommer (le champ n'apparaît qu'après le clic) */}
      <div id={renameId} popover="" className={modal}>
        <form action={updateClassFormAction} className="grid gap-4 p-5">
          <input type="hidden" name="classId" value={class_.id} />
          <label className="grid gap-1.5 text-xs font-medium text-foreground/80">
            Nouveau nom
            <input
              name="data.name"
              defaultValue={class_.name}
              required
              maxLength={100}
              className="h-10 w-full rounded-md border border-foreground/15 bg-background px-3 text-sm text-foreground outline-none focus:border-primary/50"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" popoverTarget={renameId} popoverTargetAction="hide" className={cancelButton}>
              Annuler
            </button>
            <button type="submit" className="h-9 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90">
              Enregistrer
            </button>
          </div>
        </form>
      </div>

      {/* Modal : confirmation d'archivage */}
      <div id={archiveId} popover="" className={modal}>
        <form action={removeClassFormAction} className="grid gap-4 p-5">
          <input type="hidden" name="classId" value={class_.id} />
          <div className="grid gap-1">
            <p className="text-sm font-semibold text-foreground/90">Archiver « {class_.name} » ?</p>
            <p className="text-xs text-foreground/75">La classe sera retirée de votre liste.</p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" popoverTarget={archiveId} popoverTargetAction="hide" className={cancelButton}>
              Annuler
            </button>
            <button type="submit" className="h-9 rounded-md bg-destructive px-4 text-xs font-medium text-destructive-foreground hover:bg-destructive/90">
              Archiver
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

export function PersonalClassCard({ class_, href }: PersonalClassCardProps) {
  return (
    <PersonalClassSummaryCard class_={class_} href={href}>
      <PersonalClassCardOptions class_={class_} />
    </PersonalClassSummaryCard>
  );
}
