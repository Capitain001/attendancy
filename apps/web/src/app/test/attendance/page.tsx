// src/app/test/attendance/page.tsx
"use client";

// Page de contrôle visuel : la vraie vue AttendanceTable, avec des données fictives.
import { useState } from "react";
import { AttendanceTable } from "@/components/session/attendance-list/AttendanceTable";
import type { AttendanceRow } from "@/components/session/attendance-list/helpers/buildAttendanceRows";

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

function generateMockRows(count = 60): AttendanceRow[] {
  const baseTime = new Date("2026-12-22T08:00:00Z").getTime();

  return Array.from({ length: count }, (_, i) => {
    const first = FIRST_NAMES[(i * 7) % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 11 + 3) % LAST_NAMES.length];
    // ~40% déjà confirmés, ~60% en attente
    const status: AttendanceRow["status"] = i % 5 === 0 || i % 5 === 2 ? "PRESENT" : "PENDING";

    return {
      id: String(i + 1),
      name: i % 9 === 0 ? `${first} ${last}-${LAST_NAMES[(i + 5) % LAST_NAMES.length]}` : `${first} ${last}`,
      status,
      recordedAt: new Date(baseTime + (i + 1) * 1_000),
    };
  });
}

const INITIAL_ROWS = generateMockRows();

export default function AttendanceTestPage() {
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string>>(new Set());

  const toggle = (id: string) => {
    setExcludedIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  return (
    <AttendanceTable
      rows={INITIAL_ROWS}
      excludedIds={excludedIds}
      onToggle={toggle}
      onResetExcluded={() => setExcludedIds(new Set())}
      className="h-dvh w-full"
    />
  );
}
