// src/components/personal/teacher/screen/TeacherSessionSummaryScreen.tsx
// apps/web/src/components/personal/teacher/screen/TeacherSessionSummaryScreen.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { SessionAttendanceReportData } from "@/lib/export/session-attendance/pdf";

interface TeacherSessionSummaryScreenProps {
  report: SessionAttendanceReportData;
  // Destination du bouton de sortie, propre à chaque app (web : accueil enseignant du slug, teacher : /sessions).
  backHref: string;
  // Adaptateur de sauvegarde optionnel (ex. Tauri fs/dialog sur Desktop/Android).
  // Sans lui, téléchargement navigateur standard via jsPDF.
  onSavePdf?: (file: { bytes: Uint8Array; filename: string }) => Promise<void>;
}

export function TeacherSessionSummaryScreen({
  report,
  backHref,
  onSavePdf,
}: TeacherSessionSummaryScreenProps) {
  const [isExporting, setIsExporting] = useState(false);

  const { schedule, summary } = report;
  const dateLabel = format(new Date(schedule.startTime), "EEEE d MMMM", { locale: fr });

  const handleExportPdf = async () => {
    try {
      setIsExporting(true);
      // Chargement paresseux : jsPDF reste hors du bundle initial tant que l'utilisateur n'exporte pas.
      const pdf = await import("@/lib/export/session-attendance/pdf");
      if (onSavePdf) {
        const file = await pdf.buildSessionAttendancePDFBytes(report);
        await onSavePdf(file);
      } else {
        await pdf.buildAndDownloadSessionAttendancePDF(report);
      }
      toast.success("Rapport de présence téléchargé en PDF.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Impossible de générer le rapport PDF.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background px-3 pb-3 text-foreground">
      <main className="flex flex-1 flex-col items-center justify-center text-center">
        <p className="text-8xl font-bold tabular-nums tracking-tighter">{summary.attended}</p>
        <h1 className="mt-2 text-lg">
          {summary.attended > 1 ? "présents" : "présent"} sur {summary.total}
        </h1>
        <p className="mt-10 text-sm text-muted-foreground">
          {schedule.courseName}
          <br />
          {dateLabel}
        </p>
      </main>

      <footer className="flex flex-col items-center gap-1">
        <Button asChild className="h-12 w-full">
          <Link href={backHref}>Terminer</Link>
        </Button>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="text-xs text-muted-foreground"
          disabled={isExporting}
          onClick={handleExportPdf}
        >
          {isExporting && <Loader2 className="size-3 animate-spin" />}
          Exporter en PDF
        </Button>
      </footer>
    </div>
  );
}
