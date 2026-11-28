La meilleure architecture est un **heartbeat applicatif** : une sonde HTTP légère vers ton propre backend, branchée directement dans `onlineManager`. Le principe est le même que Realtime (une preuve active de connectivité, pas un drapeau passif), mais :

- `navigator.onLine === false` reste un signal fiable (hors ligne certain) : bascule immédiate, sans sonde.
- `navigator.onLine === true` n'est qu'une présomption : la sonde la confirme. Une réponse HTTP, quel que soit son statut, prouve que le réseau et le serveur sont joignables.
- Brancher la sonde sur `onlineManager` rend tout cohérent : `useIsOffline`, la pause des requêtes TanStack Query et les retries utilisent la même vérité, et `useIsOffline` n'a presque pas à changer.
- Sonde lancée au montage, au retour du réseau, au retour sur l'onglet, puis périodiquement (rapide hors ligne pour récupérer vite, lente en ligne). Un seuil de 2 échecs évite le clignotement sur un paquet perdu.

```ts
// packages/auth/src/connectivity.ts
//
// Détection fiable de l'état en ligne : sonde HTTP active branchée sur onlineManager.
// Unités : toutes les durées ci-dessous sont en millisecondes.
import { onlineManager } from "@tanstack/react-query";

// Endpoint minimal, jamais mis en cache (le service worker ne doit pas le servir non plus).
const PROBE_URL = "/api/health";
// Au-delà, la sonde est considérée comme échouée (réseau dégradé = hors ligne).
const PROBE_TIMEOUT = 4000;
// Cadence de vérification quand tout va bien.
const ONLINE_INTERVAL = 30000;
// Cadence après un échec ou hors ligne : on veut détecter le retour du réseau vite.
const OFFLINE_INTERVAL = 5000;
// Échecs consécutifs avant de basculer hors ligne : évite le clignotement sur un paquet perdu.
const FAILURES_BEFORE_OFFLINE = 2;

// Un fetch qui aboutit prouve la joignabilité, quel que soit le statut HTTP :
// seules les erreurs réseau et le timeout font lever une exception.
async function isReachable(): Promise<boolean> {
  try {
    await fetch(PROBE_URL, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT),
    });
    return true;
  } catch {
    return false;
  }
}

// setEventListener : la fonction est appelée au premier abonné (useSyncExternalStore ou
// TanStack Query) et son nettoyage au dernier désabonnement. Aucun démarrage manuel.
onlineManager.setEventListener((setOnline) => {
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;

  const schedule = () => {
    clearTimeout(timer);
    // Pleine cadence seulement si la dernière sonde a réussi
    timer = setTimeout(run, failures === 0 ? ONLINE_INTERVAL : OFFLINE_INTERVAL);
  };

  const run = async () => {
    clearTimeout(timer);

    // navigator.onLine === false est fiable : hors ligne certain, inutile de sonder
    if (!navigator.onLine) {
      failures = FAILURES_BEFORE_OFFLINE;
      setOnline(false);
      schedule();
      return;
    }

    // Onglet masqué : on économise batterie et réseau, la sonde repart au retour de visibilité
    if (document.hidden || inFlight) {
      schedule();
      return;
    }

    inFlight = true;
    const reachable = await isReachable();
    inFlight = false;

    failures = reachable ? 0 : failures + 1;
    if (reachable) setOnline(true);
    else if (failures >= FAILURES_BEFORE_OFFLINE) setOnline(false);

    schedule();
  };

  // Le navigateur signale une coupure : bascule immédiate (signal négatif fiable)
  const handleOffline = () => {
    failures = FAILURES_BEFORE_OFFLINE;
    setOnline(false);
    schedule();
  };
  // Le navigateur signale un retour : on le confirme par une sonde
  const handleOnline = () => void run();
  const handleVisibility = () => {
    if (!document.hidden) void run();
  };

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibility);

  // Première vérification immédiate au montage
  void run();

  return () => {
    clearTimeout(timer);
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
});
```

```ts
// packages/auth/src/hooks/useIsOffline.ts
import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";
import { useAuth } from "../AuthProvider";
// Import pour effet de bord : installe la sonde active comme source de onlineManager
import "../connectivity";

// onlineManager est un store externe : useSyncExternalStore re-rend le composant
// à chaque changement, sans useEffect ni useState.
const subscribe = (onChange: () => void) =>
  onlineManager.subscribe(() => onChange());
const getSnapshot = () => onlineManager.isOnline();

export function useIsOffline() {
  // L'appareil n'a pas de connexion réseau, ou le serveur est injoignable
  // (sonde active : couvre le Wi-Fi sans internet, VPN, interfaces virtuelles).
  const isDeviceOffline = !useSyncExternalStore(subscribe, getSnapshot);

  // Le renouvellement de session a échoué faute de réseau : signal complémentaire,
  // utile si la sonde n'a pas encore tranché.
  const isSessionStale = useAuth()?.status === "offline-stale";

  return isDeviceOffline || isSessionStale;
}
```

```ts
// app/api/health/route.ts
// Endpoint de sonde : réponse vide, jamais mise en cache.
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

export function HEAD() {
  return new Response(null, { status: 204, headers });
}

export function GET() {
  return new Response(null, { status: 204, headers });
}
```

Deux points à vérifier :

- Si tu as un service worker, exclus `/api/health` de son cache, sinon il répondra « en ligne » à ta place.
- Dans un monorepo avec plusieurs apps, chaque app qui utilise `useIsOffline` doit exposer cette route (ou passe `PROBE_URL` par configuration).