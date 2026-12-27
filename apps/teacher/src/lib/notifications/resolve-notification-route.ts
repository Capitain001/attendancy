// Écran à ouvrir quand on touche une notification. Fonction pure : `data` vient du push.
export type NotificationRoute =
  | { to: "/session" }
  | { to: "/notifications" }
  | { to: "/closing/$scheduleId"; params: { scheduleId: string } };

export function resolveNotificationRoute(data: Record<string, string> | undefined): NotificationRoute {
  if (data?.kind === "CLOSE_SESSION" && data.resourceId) {
    return { to: "/closing/$scheduleId", params: { scheduleId: data.resourceId } };
  }
  if (data?.kind === "COURSE_REMINDER" || data?.resourceType === "ATTENDANCE") return { to: "/session" };
  return { to: "/notifications" };
}

// Une notification de notre serveur, adressée à l'utilisateur connecté
export function isOwnNotification(
  data: Record<string, string> | undefined,
  userId: string,
): data is Record<string, string> {
  return !!data?.notificationId && data.userId === userId;
}
