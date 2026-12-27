// Écran à ouvrir quand on touche une notification. Fonction pure : `data` vient du push.
export type NotificationRoute = "/session" | "/notifications";

export function resolveNotificationRoute(data: Record<string, string> | undefined): NotificationRoute {
  // La route de clôture arrive avec la phase 4 (rappels et clôture)
  return data?.resourceType === "ATTENDANCE" ? "/session" : "/notifications";
}

// Une notification de notre serveur, adressée à l'utilisateur connecté
export function isOwnNotification(
  data: Record<string, string> | undefined,
  userId: string,
): data is Record<string, string> {
  return !!data?.notificationId && data.userId === userId;
}
