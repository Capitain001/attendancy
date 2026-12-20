// src/components/personal/teacher/class/PersonalClassesScreen.tsx
"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ClassType } from "@/generated/prisma/browser";
import { cn } from "@/lib/utils";
import { CLASS_SECTIONS } from "./classSections";
import { PersonalClassPlaceholder } from "./PersonalClassPlaceholder";
import { PersonalClassSummaryCard, type PersonalClassSummary } from "./PersonalClassSummaryCard";

// Écran partagé web + teacher (Vite/Tauri). Règles : aucun import de Server Action ni de
// next/navigation. Tout ce qui est propre à une plateforme entre par props :
//   - classHrefBase : base des fiches (absente → cartes non cliquables)
//   - actionsById   : options rendues par l'hôte (ReactNode, sérialisable depuis un RSC)
//   - addModalIds   : popovers de création (absents → pas de bouton « Ajouter »)
export type PersonalClassesScreenProps = {
  classes: PersonalClassSummary[];
  classHrefBase?: string;
  actionsById?: Record<string, ReactNode>;
  addModalIds?: Partial<Record<ClassType, string>>;
  canAddClass?: boolean;
};

const grid = "grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3";
const tabId = (type: ClassType) => `classes-tab-${type.toLowerCase()}`;
const panelId = (type: ClassType) => `classes-panel-${type.toLowerCase()}`;

// Onglet initial : type de la classe modifiée en dernier (créée ou renommée).
function getDefaultType(classes: PersonalClassSummary[]): ClassType {
  const time = (c: PersonalClassSummary) => (c.updatedAt ? new Date(c.updatedAt).getTime() : 0);
  const latest = classes.reduce<PersonalClassSummary | undefined>(
    (acc, c) => (!acc || time(c) > time(acc) ? c : acc),
    undefined,
  );
  return latest?.type ?? CLASS_SECTIONS[0].type;
}

export function PersonalClassesScreen({
  classes,
  classHrefBase,
  actionsById,
  addModalIds,
  canAddClass = false,
}: PersonalClassesScreenProps) {
  const sections = CLASS_SECTIONS.map((section) => ({
    ...section,
    group: classes.filter((class_) => class_.type === section.type),
  }));

  const [active, setActive] = useState<ClassType>(() => getDefaultType(classes));
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeSection = sections.find((s) => s.type === active) ?? sections[0];

  // Pattern WAI-ARIA « tabs » : flèches, Home, End.
  function select(index: number) {
    setActive(sections[index].type);
    tabRefs.current[index]?.focus();
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    const count = sections.length;
    const target =
      event.key === "ArrowRight" ? (index + 1) % count
      : event.key === "ArrowLeft" ? (index - 1 + count) % count
      : event.key === "Home" ? 0
      : event.key === "End" ? count - 1
      : null;
    if (target === null) return;
    event.preventDefault();
    select(target);
  }

  const addModalId = addModalIds?.[activeSection.type];

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Types de classes" className="flex justify-between">
        {sections.map(({ type, title, group }, index) => {
          const isActive = type === activeSection.type;
          return (
            <button
              key={type}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={tabId(type)}
              aria-selected={isActive}
              aria-controls={panelId(type)}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActive(type)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "flex cursor-pointer items-baseline gap-2 border-b-2 pb-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
                isActive
                  ? "border-foreground font-bold text-foreground/90"
                  : "border-transparent text-foreground/50 hover:text-foreground/75",
              )}
            >
              {title}
              <span className="font-mono text-xs font-normal tabular-nums text-foreground/60">
                {group.length}
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={panelId(activeSection.type)}
        aria-labelledby={tabId(activeSection.type)}
        className={grid}
      >
        {addModalId && (
          <PersonalClassPlaceholder
            label={activeSection.addLabel}
            disabled={!canAddClass}
            popoverTarget={addModalId}
            className="hidden sm:flex"
          />
        )}
        {activeSection.group.map((class_) => (
          <PersonalClassSummaryCard
            key={class_.id}
            class_={class_}
            href={classHrefBase ? `${classHrefBase}/${encodeURIComponent(class_.id)}` : undefined}
          >
            {actionsById?.[class_.id]}
          </PersonalClassSummaryCard>
        ))}
      </div>
    </div>
  );
}
