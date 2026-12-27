import { createRootRouteWithContext } from "@tanstack/react-router";
import { RootLayout, type RouterContext } from "@attendancy/app";
import { Toaster } from "sonner";
import { usePushNotifications } from "../lib/notifications/push-notifications";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: TeacherRootLayout,
});

function TeacherRootLayout() {
  // Monté hors des écrans protégés : il voit aussi la déconnexion
  usePushNotifications();

  return (
    <div className="theme-teacher min-h-screen bg-background text-foreground">
      <RootLayout />
      <Toaster position="top-center" />
    </div>
  );
}
