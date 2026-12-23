// src/components/session/attendance-list/AttendanceTable.tsx
"use client";

import { useMemo, useRef, useState, type ReactNode, type UIEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  filterAndSortAttendanceRows,
  getPendingAttendanceIds,
  isPresentStatus,
  type AttendanceFilter,
  type AttendanceRow,
  type AttendanceSort,
} from "./helpers/buildAttendanceRows";
import { resolveFilterTabsVisibility } from "./helpers/resolveFilterTabsVisibility";
import { AttendanceTableRow } from "./AttendanceTableRow";

const FILTERS: { key: AttendanceFilter; label: string }[] = [
  { key: "ALL", label: "Tous" },
  { key: "PENDING", label: "En attente" },
  { key: "PRESENT", label: "Présents" },
];

const HEADER_CELL = "sticky top-0 z-20 border-b border-border bg-background py-2 font-medium";

interface AttendanceTableProps {
  rows: AttendanceRow[];
  onConfirm: (attendanceIds: string[]) => void;
  isConfirming?: boolean;
  className?: string;
}

/** Vue pure : aucune donnée serveur. Seul l'état d'écran (filtre, tri, cases cochées) vit ici. */
export function AttendanceTable({ rows, onConfirm, isConfirming = false, className }: AttendanceTableProps) {
  const [filter, setFilter] = useState<AttendanceFilter>("ALL");
  const [sort, setSort] = useState<AttendanceSort>("recordedAt");
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(new Set());
  const [showTabs, setShowTabs] = useState(true);
  const previousScrollTop = useRef(0);

  const visibleRows = useMemo(() => filterAndSortAttendanceRows(rows, filter, sort), [rows, filter, sort]);
  const pendingIds = useMemo(() => getPendingAttendanceIds(rows), [rows]);
  // Dérivé des données : une ligne confirmée (ou disparue) sort seule de la sélection,
  // une confirmation échouée reste cochée.
  const draftIds = pendingIds.filter((id) => checkedIds.has(id));
  const presentCount = rows.filter((row) => isPresentStatus(row.status)).length;

  const toggleDraft = (id: string) => {
    setCheckedIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const handleScroll = ({ currentTarget }: UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = currentTarget;
    const lastScrollTop = previousScrollTop.current;
    previousScrollTop.current = scrollTop;
    setShowTabs((isVisible) =>
      resolveFilterTabsVisibility({
        isVisible,
        previousScrollTop: lastScrollTop,
        scrollTop,
        maxScrollTop: scrollHeight - clientHeight,
      }),
    );
  };

  const sortButton = (key: AttendanceSort, label: ReactNode, title: string) => (
    <button
      type="button"
      onClick={() => setSort(key)}
      className={cn("hover:text-foreground", sort === key && "text-foreground")}
      title={title}
    >
      {label}
    </button>
  );

  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden bg-background", className)}>
      <h2 className="sr-only">Présences</h2>

      <div
        className={cn(
          "shrink-0 overflow-hidden transition-[max-height,opacity] duration-200 ease-out",
          showTabs ? "max-h-12 opacity-100" : "invisible max-h-0 opacity-0",
        )}
      >
        <nav
          className="flex items-center gap-5 overflow-x-auto border-b border-border px-3 sm:px-4"
          aria-label="Filtrer les étudiants"
        >
          {FILTERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={cn(
                "-mb-px shrink-0 border-b-2 py-2.5 text-xs font-medium transition-colors",
                filter === key
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div onScroll={handleScroll} className="relative min-h-0 flex-1 overflow-auto">
        <table className="w-full table-fixed border-separate border-spacing-0 text-left">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className={cn(HEADER_CELL, "w-8 border-r px-1 text-center")}>
                {sortButton("recordedAt", "#", "Trier par ordre d'arrivée")}
              </th>
              <th className={cn(HEADER_CELL, "border-r px-3")}>
                {sortButton("name", "Nom", "Trier par nom")}
              </th>
              <th className={cn(HEADER_CELL, "w-12 px-1 text-center sm:w-14")}>
                <button
                  type="button"
                  onClick={() => setCheckedIds(new Set(pendingIds))}
                  disabled={isConfirming || pendingIds.length === 0}
                  className="hover:text-foreground"
                  title="Tout cocher présent"
                  aria-label="Tout cocher présent"
                >
                  P
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, index) => (
              <AttendanceTableRow
                key={row.id}
                row={row}
                position={index + 1}
                isDraft={row.status === "PENDING" && checkedIds.has(row.id)}
                disabled={isConfirming}
                onToggle={() => toggleDraft(row.id)}
              />
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={3} className="border-b border-border px-4 py-12 text-center text-sm text-muted-foreground">
                  Aucun étudiant dans ce filtre.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex h-12 shrink-0 items-center justify-between gap-2 px-2 text-xs tabular-nums text-muted-foreground sm:px-4">
        <span>
          Présents : {presentCount}/{rows.length}
        </span>

        {draftIds.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 rounded-xs px-2 text-xs text-muted-foreground"
              onClick={() => setCheckedIds(new Set())}
              disabled={isConfirming}
            >
              Annuler
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-xs px-2.5 text-xs"
              onClick={() => onConfirm(draftIds)}
              disabled={isConfirming}
            >
              {isConfirming ? "Validation…" : `Valider (${draftIds.length})`}
            </Button>
          </div>
        )}
      </footer>
    </div>
  );
}
