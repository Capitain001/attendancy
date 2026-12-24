"use client";

// src/app/test/closing/page.tsx
// Page de contrôle visuel : les vrais écrans de clôture et de récapitulatif, avec des données fictives.
import { useState } from "react";
import { TeacherSessionSummaryScreen } from "@/components/personal/teacher/screen/TeacherSessionSummaryScreen";
import { Button } from "@/components/ui/button";
import { SessionClosingView } from "@/components/session/closing/SessionClosingView";
import type { ClosingChoices } from "@/components/session/closing/types";
import { buildMockReport, MOCK_ROWS, MOCK_SCHEDULE, MOCK_STUDENTS } from "./mock-closing-data";
import type { SessionAttendanceReportData } from "@/lib/export/session-attendance/pdf";

function ClosingPreview({ onClosed }: { onClosed: (report: SessionAttendanceReportData) => void }) {
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string>>(new Set());

  const toggle = (id: string) =>
    setExcludedIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <SessionClosingView
      schedule={MOCK_SCHEDULE}
      rows={MOCK_ROWS}
      students={MOCK_STUDENTS}
      excludedIds={excludedIds}
      onToggleExcluded={toggle}
      onResetExcluded={() => setExcludedIds(new Set())}
      refreshStudents={async () => MOCK_STUDENTS}
      onSubmit={(choices: ClosingChoices) => onClosed(buildMockReport(excludedIds, choices))}
      isLoading={false}
      isSubmitting={false}
    />
  );
}

export default function ClosingTestPage() {
  const [run, setRun] = useState(0);
  const [report, setReport] = useState<SessionAttendanceReportData | null>(null);
  const restart = () => {
    setReport(null);
    setRun((previous) => previous + 1);
  };

  if (!report) {
    return (
      <div className="flex h-dvh flex-col">
        <ClosingPreview key={run} onClosed={setReport} />
      </div>
    );
  }

  return (
    <>
      <TeacherSessionSummaryScreen report={report} backHref="/test/closing" />
      <Button size="sm" variant="ghost" className="fixed right-1 top-1 text-xs text-muted-foreground" onClick={restart}>
        Recommencer
      </Button>
    </>
  );
}
