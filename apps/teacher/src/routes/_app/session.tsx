import { createFileRoute } from "@tanstack/react-router";
import { useAuthUser } from "@attendancy/auth";
import TeacherSessionPage from "@/components/session/TeacherSessionPage";

export const Route = createFileRoute("/_app/session")({
  component: TeacherCurrentSessionPage,
});

// Séance en cours / prochaine : démarrage, QR code, pointage et clôture.
// À la clôture, redirection vers le rapport (/sessions/$sessionId, PR 1).
function TeacherCurrentSessionPage() {
  const user = useAuthUser();
  const teacherId = user?.organization?.teacherId;

  if (!teacherId) {
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        Profil enseignant introuvable.
      </p>
    );
  }

  return <TeacherSessionPage teacherId={teacherId} reportBasePath="/sessions" />;
}
