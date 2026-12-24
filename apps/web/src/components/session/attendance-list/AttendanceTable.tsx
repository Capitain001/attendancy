// src/components/session/attendance-list/AttendanceTable.tsx
"use client";

import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  getPendingAttendanceIds,
  isPresentStatus,
  sortAttendanceRows,
  type AttendanceRow,
  type AttendanceSort,
} from "./helpers/buildAttendanceRows";
import { AttendanceTableRow } from "./AttendanceTableRow";

const HEADER_CELL = "sticky top-0 z-20 border-b border-border bg-background py-2 font-medium";

interface AttendanceTableProps {
  rows: AttendanceRow[];
  excludedIds: ReadonlySet<string>;
  onToggle: (attendanceId: string) => void;
  onResetExcluded: () => void;
  className?: string;
  footerAction?: ReactNode;
}

/** Vue pure : aucune donnée serveur. Seul l'état d'écran (le tri ; les retraits viennent du parent) vit ici. */
export function AttendanceTable({ rows, excludedIds, onToggle, onResetExcluded, className, footerAction }: AttendanceTableProps) {
  const [sort, setSort] = useState<AttendanceSort>("recordedAt");

  const sortedRows = useMemo(() => sortAttendanceRows(rows, sort), [rows, sort]);
  const pendingIds = useMemo(() => getPendingAttendanceIds(rows), [rows]);
  // Dérivé des données : un retrait sur une ligne disparue ou déjà figée ne compte pas.
  const removedCount = pendingIds.filter((id) => excludedIds.has(id)).length;
  const presentCount =
    rows.filter((row) => isPresentStatus(row.status)).length + pendingIds.length - removedCount;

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

      <div className="relative min-h-0 flex-1 overflow-auto">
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
                  onClick={onResetExcluded}
                  disabled={removedCount === 0}
                  className="hover:text-foreground"
                  title="Tout recocher"
                  aria-label="Tout recocher"
                >
                  P
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, index) => (
              <AttendanceTableRow
                key={row.id}
                row={row}
                position={index + 1}
                isExcluded={excludedIds.has(row.id)}
                onToggle={() => onToggle(row.id)}
              />
            ))}
            {sortedRows.length === 0 && (
              <tr>
                <td colSpan={3} className="border-b border-border px-4 py-12 text-center text-sm text-muted-foreground">
                  Aucun étudiant n&apos;a encore scanné.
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
        {footerAction}
      </footer>
    </div>
  );
}
