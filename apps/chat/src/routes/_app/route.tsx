//apps/chat/src/routes/_app/route.tsx
import { useMemo } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import WebSocket from "@tauri-apps/plugin-websocket";
import { createDeviceSigner, requireAuth, useAuthUser } from "@attendancy/auth";
import { toPresenceUser } from "@attendancy/user";
import { createTauriWebSocketCtor } from "@attendancy/chat";
import { ChatSyncProvider } from "@/modules/chat";
import { useChannels } from "@/hooks/data/channels/useChannels";
import { LocalHostProvider } from "../../native/LocalHostProvider";

export const Route = createFileRoute("/_app")({
  beforeLoad: requireAuth,
  component: AppLayout,
});

// Dans l'app Tauri, le LAN passe par le plugin natif. Hors Tauri (vite seul, en développement),
// on garde le WebSocket du navigateur.
const webSocketImpl = isTauri() ? createTauriWebSocketCtor(WebSocket) : undefined;

function AppLayout() {
  const user = useAuthUser();
  // Même identité tant que l'utilisateur ne change pas : ChatSyncProvider ne relance rien
  const presenceUser = useMemo(
    () => (user ? toPresenceUser(user) : null),
    [user],
  );
  // Un signeur par utilisateur : chaque compte signe avec sa propre clé (jamais celle d'un autre
  // compte de l'appareil). Même identité tant que l'id ne change pas, comme presenceUser.
  // Le salon LAN pur (/lan) est hors de ce layout : il ne signe pas.
  const userId = presenceUser?.id;
  const deviceSigner = useMemo(
    () => (userId ? createDeviceSigner(userId) : undefined),
    [userId],
  );
  const orgId = user?.organization?.id;
  const { data } = useChannels({ enabled: !!presenceUser });
  const channelIds = useMemo(
    () => data.items.map((c) => c.id),
    [data.items],
  );

  // Local et immédiat : seulement le temps que la session se résolve, jamais le réseau
  if (!presenceUser) return null;

  return (
    <ChatSyncProvider user={presenceUser} channelIds={channelIds} webSocketImpl={webSocketImpl} sign={deviceSigner}>
      {/* Le transport local de l'hôte suit la vie du relais, pas celle de la page /local.
          Le pont (serveur → relais) aussi : il lit les canaux de l'hôte et suit les signaux de son organisation. */}
      <LocalHostProvider userId={presenceUser.id} orgId={orgId} channelIds={channelIds}>
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </LocalHostProvider>
    </ChatSyncProvider>
  );
}
