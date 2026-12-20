import { createFileRoute } from "@tanstack/react-router";
import { TeacherNotificationsPage } from "@/components/teacher/pages/TeacherNotificationsPage";

export const Route = createFileRoute("/_app/notifications")({
  component: TeacherNotifications,
});

// Historique des notifications : le composant web partagé consomme déjà les actions via l'alias RPC
// (getNotifications, markNotificationAsRead, markAllRead), toutes présentes dans l'allowlist.
function TeacherNotifications() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <TeacherNotificationsPage />
    </div>
  );
}
