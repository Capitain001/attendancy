import { createFileRoute } from "@tanstack/react-router";
import { useAuthUser } from "@attendancy/auth";
import { SessionClosingScreen } from "@/components/session/closing/SessionClosingScreen";

export const Route = createFileRoute("/_app/closing/$scheduleId")({
  component: TeacherClosingPage,
});

function TeacherClosingPage() {
  const { scheduleId } = Route.useParams();
  const teacherId = useAuthUser()?.organization?.teacherId;

  if (!teacherId) {
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        Profil enseignant introuvable.
      </p>
    );
  }

  return <SessionClosingScreen scheduleId={scheduleId} teacherId={teacherId} reportBasePath="/sessions" />;
}
