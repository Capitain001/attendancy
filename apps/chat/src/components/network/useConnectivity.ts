//apps/chat/src/components/network/useConnectivity.ts
import { useIsOffline } from "@attendancy/auth";
import { useInternetEnabled } from "@attendancy/cache";
import { useBridge } from "../../lan/useBridge";
import { useLanSession, useRoomState } from "../../lan/useLan";

// Résumé de la connectivité en trois niveaux lisibles, sans jargon. Il assemble les couches qui
// existent séparément dans l'application :
//   1. appareil et serveur (useIsOffline : appareil sans réseau, serveur injoignable, session périmée),
//   2. interrupteur Internet (décision de l'utilisateur),
//   3. salon local (session /lan ou relais d'une séance /local),
//   4. pont (serveur <-> salon local).
// Le détail technique reste dans le panneau Réseau ; ici, seulement ce qui oriente l'utilisateur.

export type ConnectivityLevel = "online" | "lan" | "offline";

export type ConnectivitySummary = {
  level: ConnectivityLevel;
  label: string;
  // Phrase d'explication courte, affichée dans le panneau et en infobulle
  hint: string;
  internetEnabled: boolean;
  // Le serveur est atteignable (faux si Internet est coupé par l'utilisateur ou injoignable)
  serverReachable: boolean;
  lanActive: boolean;
  // Nombre d'appareils connectés au salon quand cet appareil l'héberge, sinon null
  lanPeers: number | null;
  lanRole: "host" | "guest" | null;
  bridge: ReturnType<typeof useBridge>;
};

export function useConnectivity(): ConnectivitySummary {
  const internetEnabled = useInternetEnabled();
  // Inclut déjà l'interrupteur : onlineManager est aligné dessus (voir packages/cache/src/client.ts)
  const offline = useIsOffline();
  const session = useLanSession();
  const room = useRoomState(session.room);
  const bridge = useBridge();

  // Le salon compte comme actif s'il est rejoint et connecté, ou si le relais d'une séance /local
  // tourne (le pont n'est en phase « active » ou « en pause » que dans ce cas).
  const lanActive =
    (session.phase === "active" && room?.status === "connected") || bridge.phase !== "stopped";

  const serverReachable = !offline;

  let level: ConnectivityLevel;
  let label: string;
  let hint: string;
  if (serverReachable) {
    level = "online";
    label = "En ligne";
    hint = "Vos messages passent par le serveur.";
  } else if (lanActive) {
    level = "lan";
    label = "Réseau local seul";
    hint = internetEnabled
      ? "Le serveur est injoignable. Vous échangez avec les appareils du réseau local."
      : "Internet est désactivé. Vous échangez avec les appareils du réseau local.";
  } else {
    level = "offline";
    label = "Hors ligne";
    hint = internetEnabled
      ? "Aucune connexion au serveur. Vos messages partiront dès son retour."
      : "Internet est désactivé. Vos messages partiront dès sa réactivation.";
  }

  return {
    level,
    label,
    hint,
    internetEnabled,
    serverReachable,
    lanActive,
    lanPeers: session.role === "host" ? (session.hosting?.peers ?? null) : null,
    lanRole: session.role,
    bridge,
  };
}
