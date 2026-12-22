// src/app/mock/attendance/page.tsx
"use client";

import { useMemo, useRef, useState, type UIEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

type MockStatus = "PENDING" | "PRESENT";
type FilterKey = "ALL" | "PENDING" | "PRESENT";
type SortKey = "recordedAt" | "name";

interface MockStudent {
  id: string;
  name: string;
  status: MockStatus;
  recordedAt: Date;
}

const BASE_TIME = new Date("2026-12-22T08:00:00Z").getTime();

const FIRST_NAMES = [
  "Koffi", "Afi", "Kodjo", "Ablavi", "Yao", "Akossiwa", "Komivi", "Essi",
  "Follyvi", "Blandine", "Tchalla", "Christelle", "Didier", "Prisca", "Théophile",
  "Jean-Baptiste", "Marie-Chantal", "Emmanuel", "Sena", "N'Gom", "Amina", "Komi",
  "Dzidzo", "Essoham", "Ayélé", "Mawuli", "Edem", "Séraphin", "Kwame", "Delphine",
];

const LAST_NAMES = [
  "Mensah", "Lawson", "Adote", "Amegan", "Agbeko", "Foli-Bebe", "Gbedema", "Ahiable",
  "Kpodar", "Dogbe", "Essoham", "Amouzou", "Attiogbe", "Kpeglo", "Aziamble",
  "Agbodjan-Mensa", "Tettekpoe-Sodji", "Dossa", "Traoré", "Kouassi", "Sodji",
  "Boko", "Akakpo", "Koudossou", "Gnassingbe", "Abalo", "Tchagnaou", "Ouro",
];

function generateMockStudents(count = 60): MockStudent[] {
  const baseTime = new Date("2026-12-22T08:00:00Z").getTime();

  return Array.from({ length: count }, (_, i) => {
    const first = FIRST_NAMES[(i * 7) % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 11 + 3) % LAST_NAMES.length];
    // ~40% déjà confirmés, ~60% en attente
    const status: MockStatus = i % 5 === 0 || i % 5 === 2 ? "PRESENT" : "PENDING";

    return {
      id: String(i + 1),
      name: i % 9 === 0 ? `${first} ${last}-${LAST_NAMES[(i + 5) % LAST_NAMES.length]}` : `${first} ${last}`,
      status,
      recordedAt: new Date(baseTime + (i + 1) * 1_000),
    };
  });
}

const INITIAL_STUDENTS = generateMockStudents(60);

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "ALL", label: "Tous" },
  { key: "PENDING", label: "En attente" },
  { key: "PRESENT", label: "Présents" },
];

export default function AttendanceMockPage() {
  const [students, setStudents] = useState<MockStudent[]>(INITIAL_STUDENTS);
  const [draftIds, setDraftIds] = useState<Record<string, true>>({});
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("recordedAt");
  const [showTabs, setShowTabs] = useState(true);

  const lastScrollTop = useRef(0);

  const handleScroll = (e: UIEvent<HTMLDivElement>) => {
    const current = e.currentTarget.scrollTop;
    const delta = current - lastScrollTop.current;

    if (current <= 4) {
      setShowTabs(true);
    } else if (delta > 8) {
      setShowTabs(false);
    } else if (delta < -8) {
      setShowTabs(true);
    }

    lastScrollTop.current = current;
  };

  const counts = useMemo(() => {
    const pending = students.filter((s) => s.status === "PENDING").length;
    const present = students.filter((s) => s.status === "PRESENT").length;
    return { all: students.length, pending, present };
  }, [students]);

  const filteredAndSorted = useMemo(() => {
    const list =
      filter === "ALL"
        ? students
        : students.filter((s) => s.status === filter);

    return [...list].sort((a, b) => {
      if (sortKey === "recordedAt") {
        const cmp = a.recordedAt.getTime() - b.recordedAt.getTime();
        // En prod, deux scans QR peuvent arriver à la même seconde/milliseconde :
        // on départage sur l'id pour garder un ordre déterministe entre deux polls.
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      }

      const cmp = a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });
  }, [students, filter, sortKey]);

  const draftCount = Object.keys(draftIds).length;

  const toggleDraft = (id: string) => {
    setDraftIds((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });
  };

  const markAllPendingAsPresent = () => {
    const next: Record<string, true> = { ...draftIds };
    for (const s of students) {
      if (s.status === "PENDING") next[s.id] = true;
    }
    setDraftIds(next);
  };

  const confirmDrafts = () => {
    setStudents((prev) =>
      prev.map((s) => (draftIds[s.id] ? { ...s, status: "PRESENT" } : s))
    );
    setDraftIds({});
  };

  const cancelDrafts = () => setDraftIds({});

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
      <h1 className="sr-only">Présences</h1>

      {/* Tabs repliables au scroll vers le bas */}
      <div
        className={cn(
          "shrink-0 overflow-hidden transition-[max-height,opacity] duration-200 ease-out",
          showTabs ? "max-h-12 opacity-100" : "max-h-0 opacity-0"
        )}
      >
        <nav
          className="flex items-center gap-5 overflow-x-auto border-b border-border px-3 sm:px-4"
          aria-label="Filtrer les étudiants"
        >
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px shrink-0 border-b-2 py-2.5 text-xs font-medium transition-colors",
                  active
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Conteneur scrollable */}
      <div
        onScroll={handleScroll}
        className="relative min-h-0 flex-1 overflow-y-auto overflow-x-auto"
      >
        <table className="w-full table-fixed border-separate border-spacing-0 text-left">
          <thead>
            <tr className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <th className="sticky top-0 z-20 w-8 border-b border-r border-border bg-background px-1 py-2 text-center font-normal">
                <button
                  type="button"
                  onClick={() => setSortKey("recordedAt")}
                  className={cn(
                    "inline-flex items-center justify-center hover:text-foreground",
                    sortKey === "recordedAt" && "text-foreground"
                  )}
                  title="Trier par ordre d'arrivée"
                >
                  #
                </button>
              </th>

              <th className="sticky top-0 z-20 border-b border-r border-border bg-background px-3 py-2 font-medium">
                <button
                  type="button"
                  onClick={() => setSortKey("name")}
                  className={cn(
                    "inline-flex items-center hover:text-foreground",
                    sortKey === "name" && "text-foreground"
                  )}
                  title="Trier par nom"
                >
                  Nom
                </button>
              </th>

              <th className="sticky top-0 z-20 w-12 border-b border-border bg-background px-1 py-2 text-center font-medium sm:w-14">
                <button
                  type="button"
                  onClick={markAllPendingAsPresent}
                  className="hover:text-foreground"
                  title="Tout cocher présent"
                >
                  P
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            {filteredAndSorted.map((s, index) => {
              const isConfirmed = s.status === "PRESENT";
              const isDraft = !isConfirmed && Boolean(draftIds[s.id]);
              const isChecked = isConfirmed || isDraft;

              return (
                <tr
                  key={s.id}
                  onClick={() => {
                    if (!isConfirmed) toggleDraft(s.id);
                  }}
                  className={cn(
                    "select-none transition-colors",
                    isConfirmed
                      ? "text-muted-foreground"
                      : "cursor-pointer active:bg-muted/60"
                  )}
                >
                  <td className="w-8 border-b border-r border-border px-1 py-1.5 text-center font-mono text-[11px] text-muted-foreground tabular-nums sm:py-2">
                    {index + 1}
                  </td>

                  <td className="min-w-0 border-b border-r border-border px-3 py-1.5 text-sm sm:py-2">
                    <span
                      className={cn(
                        "block truncate",
                        !isConfirmed && "font-medium text-foreground"
                      )}
                      title={s.name}
                    >
                      {s.name}
                    </span>
                  </td>

                  {/* Case Présent : stopPropagation évite le double toggle */}
                  <td
                    className="border-b border-border p-0 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="flex h-9 w-full cursor-pointer items-center justify-center sm:h-10">
                      <Checkbox
                        checked={isChecked}
                        disabled={isConfirmed}
                        onCheckedChange={() => toggleDraft(s.id)}
                        aria-label={`Marquer ${s.name} présent`}
                        className={cn(
                          "rounded-xs transition-all",
                          isConfirmed &&
                          "opacity-35 data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background",
                          isDraft &&
                          "ring-1 ring-foreground/15 data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background"
                        )}
                      />
                    </label>
                  </td>
                </tr>
              );
            })}

            {filteredAndSorted.length === 0 && (
              <tr>
                <td
                  colSpan={3}
                  className="border-b border-border px-4 py-12 text-center text-sm text-muted-foreground"
                >
                  Aucun étudiant dans ce filtre.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pied de page fixe : ratio à gauche, actions de validation à droite */}
      <footer className="flex h-12 shrink-0 items-center justify-between gap-2 px-2 text-xs text-muted-foreground tabular-nums sm:px-4">
        <span>
          Présents : {counts.present}/{counts.all}
        </span>

        {draftCount > 0 && (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 rounded-xs px-2 text-xs text-muted-foreground"
              onClick={cancelDrafts}
            >
              Annuler
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-xs px-2.5 text-xs"
              onClick={confirmDrafts}
            >
              Valider ({draftCount})
            </Button>
          </div>
        )}
      </footer>
    </div>
  );
}