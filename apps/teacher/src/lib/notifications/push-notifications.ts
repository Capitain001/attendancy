// Notifications natives (FCM), Android seulement : token, affichage dans l'app et toucher.
import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { addPluginListener, type PluginListener } from "@tauri-apps/api/core";
import {
  createChannel,
  Importance,
  onNotificationClicked,
  onNotificationReceived,
  registerForPushNotifications,
  unregisterForPushNotifications,
} from "@choochmeque/tauri-plugin-notifications-api";
import { api, getDeviceId, useAuthUser } from "@attendancy/auth";
import { toast } from "sonner";
import { createPushTokenSync } from "./push-token-sync";
import { isOwnNotification, resolveNotificationRoute } from "./resolve-notification-route";

// Même identifiant que le canal envoyé par le serveur (services/notification/push.ts)
const COURSE_CHANNEL = "courses";

const tokenSync = createPushTokenSync((token) =>
  api.setPushTokenAction({ deviceId: getDeviceId(), token, app: "TEACHER" }),
);

// Le plugin n'est compilé que dans l'APK : ni le web ni le bureau ne l'appellent
const isAndroidApp = () =>
  "__TAURI_INTERNALS__" in window && /Android/i.test(navigator.userAgent);

export function usePushNotifications() {
  const userId = useAuthUser()?.id;
  const navigate = useNavigate();
  const connected = useRef(false);

  useEffect(() => {
    if (!isAndroidApp()) return;

    if (!userId) {
      // Déconnexion : le serveur efface déjà le token ; on le supprime aussi chez FCM
      if (connected.current) {
        connected.current = false;
        tokenSync.reset();
        unregisterForPushNotifications().catch((error) =>
          console.warn("[push] token non supprimé:", error),
        );
      }
      return;
    }
    connected.current = true;

    let disposed = false;
    let syncing = false;
    const listeners: PluginListener[] = [];
    const listen = async (subscription: Promise<PluginListener>) => {
      const listener = await subscription;
      if (disposed) await listener.unregister();
      else listeners.push(listener);
    };

    // La permission est demandée par le plugin (Android 13+). Refus : l'app fonctionne normalement.
    const sync = async (token?: string) => {
      if (syncing) return;
      syncing = true;
      try {
        const current = token ?? (await registerForPushNotifications());
        if (!disposed) await tokenSync.send(userId, current);
      } catch (error) {
        console.warn("[push] token non envoyé:", error);
      } finally {
        syncing = false;
      }
    };

    const open = (data: Record<string, string> | undefined) =>
      navigate({ to: resolveNotificationRoute(data) });

    const start = async () => {
      await createChannel({ id: COURSE_CHANNEL, name: "Cours", importance: Importance.High });
      // Toucher une notification, y compris celle qui a lancé l'app
      await listen(
        onNotificationClicked(({ data }) => {
          if (isOwnNotification(data, userId)) open(data);
        }),
      );
      // App ouverte : Android n'affiche rien, un toast suffit
      await listen(
        onNotificationReceived((notification) => {
          const { source, title, body, extra } = notification as typeof notification & {
            source?: string;
            extra?: Record<string, string>;
          };
          if (source !== "push" || !isOwnNotification(extra, userId)) return;
          toast(title, {
            description: body,
            action: { label: "Voir", onClick: () => open(extra) },
          });
        }),
      );
      // Renouvellement du token par FCM
      await listen(
        addPluginListener<{ token: string }>("notifications", "push-token", ({ token }) => {
          void sync(token);
        }),
      );
      await sync();
    };
    void start().catch((error) => console.warn("[push] initialisation impossible:", error));

    // Permission accordée depuis les réglages, ou envoi échoué : nouvel essai au retour
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisible);
      for (const listener of listeners) void listener.unregister();
    };
  }, [userId, navigate]);
}
