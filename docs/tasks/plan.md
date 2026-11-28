Voici les trois fichiers complets. Il n'y a ni route ni action RPC à ajouter, puisque la sonde vise Supabase.

```ts
// packages/auth/src/reachability.ts
/// <reference types="vite/client" />
//
// Joignabilité du backend, déduite des échanges réels plutôt que d'un battement de cœur.
// - Entrée en état « injoignable » : un appel RPC échoue (reportUnreachable, appelé par api.ts).
// - Sortie : n'importe quel appel RPC qui aboutit (reportReachable), ou une sonde de reprise.
// La sonde n'existe que pendant l'état « injoignable » ET tant que le store a un abonné :
// en régime normal, aucun minuteur, aucun écouteur, aucun trafic.
// Elle vise la racine du projet Supabase : une réponse, quel que soit son statut, prouve que
// le réseau sort. Le chemin évite les endpoints d'auth limités par IP (/auth/v1/token...),
// dont le budget sert au renouvellement de session.
// Unités : toutes les durées ci-dessous sont en millisecondes.
import { useSyncExternalStore } from "react";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string) || "";

// Au-delà, la sonde est considérée comme échouée.
const PROBE_TIMEOUT = 4000;
// Délai avant la première sonde de reprise, doublé à chaque échec jusqu'au plafond.
const FIRST_DELAY = 10000;
const MAX_DELAY = 60000;
// Variation aléatoire (±20 %) : les clients ne frappent pas tous à la même seconde.
const JITTER = 0.2;

let lost = false;
let probing = false;
// Nombre de sondes de reprise déjà tentées : pilote l'espacement croissant.
let attempt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function nextDelay() {
  const base = Math.min(FIRST_DELAY * 2 ** attempt, MAX_DELAY);
  return base * (1 + (Math.random() * 2 - 1) * JITTER);
}

// Une réponse (même opaque ou en erreur HTTP) prouve la joignabilité : seule une erreur
// réseau ou le timeout fait rejeter. no-cors : aucun en-tête CORS requis, on ne lit rien.
async function probe() {
  probing = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT);
  try {
    await fetch(`${SUPABASE_URL}/`, {
      method: "HEAD",
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    reportReachable();
  } catch {
    // Toujours injoignable : le prochain passage du minuteur réessaiera
  } finally {
    clearTimeout(timeout);
    probing = false;
  }
}

// Conditions d'une sonde : on se croit injoignable, l'interface réseau est présente
// (sinon la réponse est connue d'avance) et l'onglet est visible (batterie, réseau).
async function recover() {
  if (!lost || probing || !navigator.onLine || document.hidden) return;
  await probe();
}

// Un seul minuteur, actif seulement hors ligne et avec au moins un abonné.
function schedule() {
  clearTimeout(timer);
  timer = undefined;
  if (!lost || listeners.size === 0) return;
  timer = setTimeout(() => {
    void recover().finally(() => {
      attempt += 1;
      schedule();
    });
  }, nextDelay());
}

function setLost(value: boolean) {
  if (lost === value) return;
  lost = value;
  attempt = 0;
  schedule();
  listeners.forEach((listener) => listener());
}

// Appelés par api.ts : une réponse HTTP, quel que soit son statut, prouve la joignabilité.
export const reportReachable = () => setLost(false);
export const reportUnreachable = () => setLost(true);

// Retour du réseau ou de l'onglet : sonde immédiate, espacement remis à zéro.
const onWake = () => {
  attempt = 0;
  void recover().finally(schedule);
};

// Écouteurs installés au premier abonné et retirés au dernier : rien ne tourne sans consommateur.
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (listeners.size === 1) {
    window.addEventListener("online", onWake);
    document.addEventListener("visibilitychange", onWake);
    schedule();
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      window.removeEventListener("online", onWake);
      document.removeEventListener("visibilitychange", onWake);
      clearTimeout(timer);
      timer = undefined;
    }
  };
}

const getSnapshot = () => lost;

// Vrai quand le dernier appel connu au backend a échoué et qu'aucune preuve de retour n'est arrivée.
export const useBackendLost = () => useSyncExternalStore(subscribe, getSnapshot);
```

```ts
//packages\auth\src\api.ts
import type { ApiClient } from "@attendancy/types";
import { NetworkError } from "@attendancy/rpc/error";
import { getToken } from "./session";
import { supabase } from "./supabase";
import { API_URL } from "./url";
import { reportReachable, reportUnreachable } from "./reachability";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const reviver = (_: string, v: unknown) =>
  typeof v === "string" && ISO.test(v) ? new Date(v) : v;
// L'inscription est le seul appel RPC desktop accessible sans session.
const PUBLIC_ACTIONS = new Set(["signupPersonalDesktopAction"]);

function send(action: string, input: unknown, token?: string) {
  return fetch(`${API_URL}/api/rpc/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: input === undefined ? undefined : JSON.stringify(input),
  }).then(
    (res) => {
      // Une réponse HTTP, quel que soit son statut, prouve que le backend est joignable
      reportReachable();
      return res;
    },
    () => {
      // Échec réseau : alimente l'indicateur hors ligne (reachability.ts)
      reportUnreachable();
      throw new NetworkError("Réseau indisponible");
    },
  );
}

export const api = new Proxy(
  {},
  {
    get: (_, action: string) => async (input?: unknown) => {
      const token = await getToken();
      if (!token && !PUBLIC_ACTIONS.has(action))
        return { error: "Not authenticated" };

      let res = await send(action, input, token ?? undefined);

      if (res.status === 401 && token) {
        // un seul refresh, un seul rejeu
        const { data, error } = await supabase.auth.refreshSession();
        if (error || !data.session) return { error: "Not authenticated" };
        res = await send(action, input, data.session.access_token);
      }

      return JSON.parse(await res.text(), reviver);
    },
  },
) as ApiClient;
```

```ts
//packages\auth\src\hooks\useIsOffline.ts
import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";
import { useAuth } from "../AuthProvider";
import { useBackendLost } from "../reachability";

// onlineManager est un store externe : useSyncExternalStore re-rend le composant
// à chaque changement, sans useEffect ni useState.
const subscribe = (onChange: () => void) =>
  onlineManager.subscribe(() => onChange());
const getSnapshot = () => onlineManager.isOnline();

export function useIsOffline() {
  // L'appareil n'a pas de connexion réseau (navigator.onLine).
  const isDeviceOffline = !useSyncExternalStore(subscribe, getSnapshot);

  // L'appareil se croit en ligne mais le backend ne répond plus : dernier appel RPC en
  // échec réseau (Wi-Fi sans internet, VPN, serveur injoignable). Repasse « joignable » au
  // premier appel qui aboutit, ou par la sonde de reprise (reachability.ts).
  const isBackendLost = useBackendLost();

  // L'appareil se croit en ligne, mais le renouvellement de session a échoué
  // faute de réseau (Wi-Fi sans internet, serveur injoignable). Aucune requête
  // n'est lancée pour l'utilisateur courant : cette ligne est le seul signal.
  const isSessionStale = useAuth()?.status === "offline-stale";

  return isDeviceOffline || isBackendLost || isSessionStale;
}
```

**À savoir**

- **Aucun changement ailleurs :** `client.ts`, `hooks/index.ts`, `index.ts` et `Header.tsx` restent tels quels.
- **`apps/desktop` :** il a sa propre copie de `api.ts` et n'est pas couvert. S'il doit afficher l'indicateur, il lui faut les mêmes deux appels `reportReachable` / `reportUnreachable`, et `reachability.ts` y serait importé depuis `@attendancy/auth`, si tu l'exportes.
- **À tester une fois dans les devtools (Réseau) :** coupe le réseau (mode « Offline » avec `navigator.onLine` à vrai n'est pas ce cas, utilise plutôt un Wi-Fi sans internet ou un blocage du domaine du backend), puis vérifie que la sonde part et que l'espacement croît à 10, 20, 40 puis 60 s. Si la racine Supabase se comporte mal sur ton projet, change uniquement l'URL de `probe`.
- **Oscillation possible :** si Vercel est tombé et que Supabase répond, la sonde te remet « en ligne » et le prochain appel RPC te remet « injoignable ». Le minuteur s'arrête dès que l'état est « joignable », donc l'oscillation suit le rythme de tes vrais appels, pas celui de la sonde.