import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getSessionReportAction } from "@/services/session/actions";
import { TeacherSessionSummaryScreen } from "@/components/personal/teacher/screen/TeacherSessionSummaryScreen";

export const Route = createFileRoute("/_app/sessions/$sessionId")({
  component: TeacherSessionReportPage,
});

function TeacherSessionReportPage() {
  const { sessionId } = Route.useParams();

  const { data: report, isPending, error } = useQuery({
    queryKey: ["teacher", "session-report", sessionId],
    queryFn: async () => {
      const res = await getSessionReportAction(sessionId);
      if ("error" in res || !res.data) {
        throw new Error(("error" in res && res.error) || "Impossible de charger le rapport.");
      }
      return res.data;
    },
  });

  if (isPending) {
    return <p className="p-6 text-sm text-muted-foreground">Chargement du rapport…</p>;
  }

  if (error || !report) {
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        {error instanceof Error ? error.message : "Impossible de charger le rapport."}
      </p>
    );
  }

  // Le résumé est conçu plein écran : on lui laisse son propre défilement au-dessus de la barre de navigation.
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <TeacherSessionSummaryScreen report={report} backHref="/sessions" />
    </div>
  );
}
