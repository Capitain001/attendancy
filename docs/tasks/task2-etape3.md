Étape 3 livrée.

Pour que la logique tienne, l'interrupteur agit sur `onlineManager` de TanStack Query, qui met en pause les requêtes et les mutations. Le hook realtime d'`apps/web` lit donc `onlineManager`, et non `@attendancy/cache` : `persister.ts` touche à `document` à l'import, ce qui ferait planter un rendu serveur Next. Conséquence : le realtime se coupe aussi quand l'appareil perd son réseau, ce qu'il ne faisait pas avant, et il se rétablit au retour.

Avant de lancer :
- Ajoute `"@attendancy/cache": "workspace:*"` dans les `dependencies` de `apps/chat/package.json`, puis `bun install`. `apps/chat` n'a pas cette dépendance et `InternetSwitch` l'importe.
- Si `check-types` se plaint de `react` dans `packages/cache`, déclare `react` en `peerDependencies` de ce paquet.

## `packages/cache/src/connectivity.ts` (nouveau)

```ts
//packages\cache\src\connectivity.ts
import { useSyncExternalStore } from "react";

// Interrupteur Internet : décision de l'UTILISATEUR (« l'app ne doit plus utiliser Internet »),
// distincte de l'état réel du réseau (navigator.onLine) et de la joignabilité du backend
// (reachability.ts, dans auth). Persisté, et lu de façon synchrone à l'import : client.ts en a
// besoin pour initialiser onlineManager avant le premier rendu.
//
// Il porte ce que l'app décide, pas ce que le système permet : il coupe les requêtes de l'app
// (TanStack Query, RPC, Supabase), pas le trafic d'une autre application ni du système.

const KEY = "attendancy-internet-enabled";
const OFF = "off";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== OFF;
  } catch {
    return true; // stockage indisponible : comportement par défaut, Internet autorisé
  }
}

let enabled = read();
const listeners = new Set<() => void>();
// `initial` : vrai pour l'appel fait à l'enregistrement (état de départ), faux pour un changement
const effects = new Set<(enabled: boolean, initial: boolean) => void>();

export const isInternetEnabled = () => enabled;

export function setInternetEnabled(value: boolean) {
  if (enabled === value) return;
  enabled = value;
  try {
    localStorage.setItem(KEY, value ? "on" : OFF);
  } catch {
    /* indisponible : le choix vaut pour cette session */
  }
  // Effets de bord d'abord (Supabase...), puis abonnés (onlineManager, interface)
  effects.forEach((effect) => effect(value, false));
  listeners.forEach((listener) => listener());
}

export function subscribeInternet(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Effet de bord lié à l'interrupteur, hors de ce paquet (qui ne connaît pas Supabase).
// Appelé tout de suite avec l'état courant, puis à chaque changement.
export function registerInternetEffect(effect: (enabled: boolean, initial: boolean) => void) {
  effects.add(effect);
  effect(enabled, true);
  return () => void effects.delete(effect);
}

// true côté serveur : aucun interrupteur hors du navigateur
export const useInternetEnabled = () => useSyncExternalStore(subscribeInternet, isInternetEnabled, () => true);
```

## `packages/cache/src/client.ts`

```ts
//packages\cache\src\client.ts
import { QueryClient, onlineManager } from "@tanstack/react-query";
import { NetworkError } from "@attendancy/rpc/error";
import { isInternetEnabled, subscribeInternet } from "./connectivity";

// « En ligne » = l'appareil a une interface réseau ET l'utilisateur n'a pas coupé Internet.
const syncOnline = () => onlineManager.setOnline(navigator.onLine && isInternetEnabled());

// L'écouteur par défaut de onlineManager est neutralisé : son événement « online » réactiverait
// les requêtes malgré l'interrupteur. Tout passe par syncOnline, qui écoute le navigateur ET
// l'interrupteur, et ne se désinscrit jamais (l'écouteur par défaut se coupe sans abonné).
onlineManager.setEventListener(() => undefined);
window.addEventListener("online", syncOnline);
window.addEventListener("offline", syncOnline);
subscribeInternet(syncOnline);

// Selon la version, onlineManager se croit en ligne tant qu'il ne reçoit pas d'événement
// "offline". Si l'app est lancée sans réseau (ou avec Internet coupé), aucun événement
// n'arrive : il se tromperait. On l'aligne donc sur l'état réel au démarrage.
syncOnline();

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: Infinity, // jamais d'expiration : le cache reste lisible tant que l'utilisateur n'est pas déconnecté
      staleTime: 60_000, // périmé = rafraîchi en arrière-plan quand le réseau est là, l'affichage n'est pas retiré
      retry: (count, error) => !(error instanceof NetworkError) && count < 2,
    },
  },
});
```

## `packages/cache/src/index.ts`

```ts
//packages\cache\src\index.ts
export { queryClient } from "./client";
export { queryPersister } from "./persister";
export { clearLocalData, claimLocalData , getCacheOwner  } from "./clear";
export { CACHE_SCHEMA_VERSION } from "./config";
export {
  isInternetEnabled,
  registerInternetEffect,
  setInternetEnabled,
  subscribeInternet,
  useInternetEnabled,
} from "./connectivity";
```

## `packages/cache/src/connectivity.test.ts` (nouveau)

```ts
//packages\cache\src\connectivity.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  };
}

// Le module lit localStorage à l'import : chaque cas le recharge avec son propre stockage
async function load(initial: Record<string, string> = {}) {
  vi.resetModules();
  const storage = fakeStorage(initial);
  vi.stubGlobal("localStorage", storage);
  return { storage, mod: await import("./connectivity") };
}

afterEach(() => vi.unstubAllGlobals());

describe("interrupteur Internet", () => {
  it("est actif par défaut", async () => {
    const { mod } = await load();
    expect(mod.isInternetEnabled()).toBe(true);
  });

  it("relit son état persisté au démarrage", async () => {
    const { mod } = await load({ "attendancy-internet-enabled": "off" });
    expect(mod.isInternetEnabled()).toBe(false);
  });

  it("persiste le changement et prévient une seule fois chaque abonné et chaque effet", async () => {
    const { mod, storage } = await load();
    const listener = vi.fn();
    const effect = vi.fn();
    mod.subscribeInternet(listener);
    mod.registerInternetEffect(effect);
    effect.mockClear(); // l'appel initial est vérifié à part

    mod.setInternetEnabled(false);
    mod.setInternetEnabled(false); // inchangé : rien

    expect(mod.isInternetEnabled()).toBe(false);
    expect(storage.data.get("attendancy-internet-enabled")).toBe("off");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(effect).toHaveBeenCalledTimes(1);
    expect(effect).toHaveBeenCalledWith(false, false);

    mod.setInternetEnabled(true);
    expect(storage.data.get("attendancy-internet-enabled")).toBe("on");
  });

  it("applique un effet tout de suite avec l'état courant, puis cesse après désinscription", async () => {
    const { mod } = await load({ "attendancy-internet-enabled": "off" });
    const effect = vi.fn();
    const unregister = mod.registerInternetEffect(effect);
    expect(effect).toHaveBeenCalledWith(false, true);

    unregister();
    mod.setInternetEnabled(true);
    expect(effect).toHaveBeenCalledTimes(1);
  });

  it("reste utilisable quand le stockage est indisponible", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("indisponible");
      },
      setItem: () => {
        throw new Error("indisponible");
      },
    });
    const mod = await import("./connectivity");
    expect(mod.isInternetEnabled()).toBe(true);
    expect(() => mod.setInternetEnabled(false)).not.toThrow();
    expect(mod.isInternetEnabled()).toBe(false);
  });
});
```

## `packages/cache/src/client.test.ts` (nouveau)

```ts
//packages\cache\src\client.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// Branchement de onlineManager sur l'interrupteur : le cas qui compte est que l'événement
// « online » du navigateur ne réactive pas les requêtes quand Internet est coupé.
const handlers = new Map<string, () => void>();
let deviceOnline = true;

beforeEach(() => {
  handlers.clear();
  deviceOnline = true;
  vi.resetModules();
  vi.stubGlobal("window", { addEventListener: (type: string, fn: () => void) => handlers.set(type, fn) });
  vi.stubGlobal("navigator", {
    get onLine() {
      return deviceOnline;
    },
  });
});

async function load(stored: Record<string, string> = {}) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored[key] ?? null,
    setItem: () => {},
  });
  const { onlineManager } = await import("@tanstack/react-query");
  await import("./client");
  const connectivity = await import("./connectivity");
  return { onlineManager, connectivity };
}

describe("onlineManager et interrupteur Internet", () => {
  it("est en ligne au démarrage quand l'appareil l'est et que l'interrupteur est actif", async () => {
    const { onlineManager } = await load();
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("démarre hors ligne quand Internet est coupé", async () => {
    const { onlineManager } = await load({ "attendancy-internet-enabled": "off" });
    expect(onlineManager.isOnline()).toBe(false);
  });

  it("l'interrupteur coupe puis rétablit, et l'événement « online » ne le contourne pas", async () => {
    const { onlineManager, connectivity } = await load();

    connectivity.setInternetEnabled(false);
    expect(onlineManager.isOnline()).toBe(false);

    deviceOnline = true;
    handlers.get("online")?.();
    expect(onlineManager.isOnline()).toBe(false);

    connectivity.setInternetEnabled(true);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("l'appareil sans réseau reste hors ligne même avec Internet autorisé", async () => {
    const { onlineManager } = await load();
    deviceOnline = false;
    handlers.get("offline")?.();
    expect(onlineManager.isOnline()).toBe(false);
    deviceOnline = true;
    handlers.get("online")?.();
    expect(onlineManager.isOnline()).toBe(true);
  });
});
```

## `packages/auth/src/api.ts`

```ts
//packages\auth\src\api.ts
import type { ApiClient } from "@attendancy/types";
import { NetworkError } from "@attendancy/rpc/error";
import { isInternetEnabled } from "@attendancy/cache";
import { getToken } from "./session";
import { supabase } from "./supabase";
import { API_URL } from "./url";
import { reportReachable, reportUnreachable } from "./reachability";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const reviver = (_: string, v: unknown) =>
  typeof v === "string" && ISO.test(v) ? new Date(v) : v;
// L'inscription est le seul appel RPC desktop accessible sans session.
const PUBLIC_ACTIONS = new Set(["signupPersonalDesktopAction"]);

// Interrupteur Internet coupé : aucun trafic. Ce n'est pas une panne du backend (donc pas de
// reportUnreachable), mais l'appelant voit la même erreur réseau : le moteur du chat laisse
// alors les messages en attente.
const internetOff = () => new NetworkError("Internet désactivé");

function send(action: string, input: unknown, token?: string) {
  // Vérifié aussi ici : l'interrupteur peut être coupé entre la lecture du jeton et l'envoi
  if (!isInternetEnabled()) return Promise.reject(internetOff());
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
      // Avant même de lire le jeton : getToken peut déclencher un renouvellement de session
      if (!isInternetEnabled()) throw internetOff();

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

## `packages/auth/src/supabase.ts`

```ts
// packages\auth\src\supabase.ts

/// <reference types="vite/client" />
import { createClient } from "@supabase/supabase-js";
import { isInternetEnabled, registerInternetEffect } from "@attendancy/cache";

const url = (import.meta.env.VITE_SUPABASE_URL as string) || "";
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || "";

// Internet coupé : toute requête de Supabase (renouvellement de jeton, connexion) échoue tout
// de suite comme une erreur réseau. supabase-js la classe alors « récupérable » : la session
// passe en `offline-stale` (session.ts), exactement comme hors ligne, sans attendre un délai.
const guardedFetch: typeof fetch = (input, init) =>
  isInternetEnabled() ? fetch(input, init) : Promise.reject(new TypeError("Internet désactivé"));

export const supabase = createClient(url, anon, {
  auth: {
    persistSession: true,
    storageKey: "attendancy-auth",
    storage: typeof window !== "undefined" ? window.localStorage : undefined,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
  global: { fetch: guardedFetch },
});

// Le minuteur de renouvellement s'arrête quand Internet est coupé, et repart à la réactivation
// (il renouvelle alors tout de suite le jeton expiré). Au démarrage avec Internet actif, on ne
// touche à rien : la gestion par défaut (qui suspend le minuteur quand la fenêtre est cachée) reste.
// Après une réactivation, start/stopAutoRefresh désactivent cette suspension : le minuteur tourne
// aussi fenêtre cachée.
// Démarrage avec Internet coupé : le minuteur peut encore démarrer (initialisation asynchrone),
// mais ses renouvellements échouent aussitôt, bloqués par guardedFetch.
registerInternetEffect((enabled, initial) => {
  if (initial && enabled) return;
  if (enabled) void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});
```

## `packages/auth/src/reachability.ts`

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
// Internet coupé par l'utilisateur (connectivity.ts) : aucune sonde, jamais. À la réactivation,
// elle repart tout de suite.
// Unités : toutes les durées ci-dessous sont en millisecondes.
import { useSyncExternalStore } from "react";
import { isInternetEnabled, subscribeInternet } from "@attendancy/cache";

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
let offInternet: (() => void) | undefined;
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

// Conditions d'une sonde : on se croit injoignable, Internet n'est pas coupé par l'utilisateur,
// l'interface réseau est présente (sinon la réponse est connue d'avance) et l'onglet est
// visible (batterie, réseau).
async function recover() {
  if (!lost || probing || !isInternetEnabled() || !navigator.onLine || document.hidden) return;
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

// Retour du réseau, de l'onglet ou de l'interrupteur Internet : sonde immédiate, espacement
// remis à zéro. Internet coupé : recover() ne fait rien.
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
    offInternet = subscribeInternet(onWake);
    schedule();
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      window.removeEventListener("online", onWake);
      document.removeEventListener("visibilitychange", onWake);
      offInternet?.();
      offInternet = undefined;
      clearTimeout(timer);
      timer = undefined;
    }
  };
}

const getSnapshot = () => lost;

// Vrai quand le dernier appel connu au backend a échoué et qu'aucune preuve de retour n'est arrivée.
export const useBackendLost = () => useSyncExternalStore(subscribe, getSnapshot);
```

## `apps/web/src/hooks/chat/useOnline.ts` (nouveau)

```ts
// src/hooks/chat/useOnline.ts
import { useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'

// « En ligne » au sens de TanStack Query : l'appareil a un réseau ET Internet n'est pas coupé par
// l'utilisateur (côté app Tauri, l'interrupteur pilote onlineManager). Lu ici plutôt que dans
// @attendancy/cache, qui touche au navigateur à l'import et ne doit pas être chargé côté serveur.
const subscribe = (onChange: () => void) => onlineManager.subscribe(() => onChange())

// true côté serveur : le rendu serveur n'ouvre aucune connexion de toute façon
export const useOnline = () => useSyncExternalStore(subscribe, () => onlineManager.isOnline(), () => true)
```

## `apps/web/src/hooks/chat/use-realtime-chat.ts`

```ts
// src/hooks/chat/use-realtime-chat.ts
'use client'

import { PresenceUser } from '@attendancy/user'
import { createClient } from '@/utils/supabase/client'
import type { GetMessagesDto } from '@attendancy/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ANONYMOUS_NAME, TYPING_EXPIRE_MS, TYPING_THROTTLE_MS } from './constants'

interface UseRealtimeChatProps {
  channelId: string
  user?: PresenceUser
  // Faux = aucune connexion temps réel (hors ligne, ou Internet coupé par l'utilisateur) :
  // le canal est retiré, et Supabase ferme sa socket quand il n'en reste aucun.
  // Vrai = comportement habituel.
  enabled?: boolean
}

type PersistedMessage = GetMessagesDto[number]

// Les champs communs sont dérivés du DTO (Pick = liste blanche de ce qui transite en broadcast).
// createdAt / editedAt sont redéfinis : Date côté base, chaîne ISO sur le canal temps réel (JSON).
// user est redéfini : le broadcast ne porte que l'id et le nom d'affichage.
// user.id est affirmé par l'émetteur : à utiliser pour la mise en page uniquement
// (alignement, regroupement), jamais pour un contrôle d'accès. null = auteur inconnu.
export type RealtimeMessage = Pick<PersistedMessage, 'id' | 'content' | 'parentId'> & {
  createdAt: string
  // Posé par le serveur à chaque édition (null = jamais modifié). Sert aussi de version.
  editedAt: string | null
  user: { id: string | null; name: string }
}

// Édition reçue ou émise : surcouche d'affichage par-dessus le message (cache / temps réel)
export type MessagePatch = { content: string; editedAt: string }
type MessageUpdateEvent = MessagePatch & { id: string }
type MessageDeleteEvent = { id: string }

// parentId optionnel à l'envoi : un message racine n'a pas à le passer
type SendRealtimeMessageInput = Pick<RealtimeMessage, 'content' | 'id' | 'createdAt'> &
  Partial<Pick<RealtimeMessage, 'parentId'>>

// Payload tel que reçu : un client pas encore à jour peut omettre parentId / editedAt / user.id
type ReceivedMessage = Omit<RealtimeMessage, 'parentId' | 'editedAt' | 'user'> & {
  parentId?: string | null
  editedAt?: string | null
  user?: { id?: string | null; name?: string }
}

const EVENT_MESSAGE_TYPE = 'message'
const EVENT_UPDATE = 'message:update'
const EVENT_DELETE = 'message:delete'
const EVENT_TYPING = 'typing'

type TypingEvent = { id: string; typing: boolean }

const isTypingEvent = (payload: unknown): payload is TypingEvent => {
  const e = payload as Partial<TypingEvent> | null
  return typeof e?.id === 'string' && typeof e.typing === 'boolean'
}

const withoutId = (current: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  if (!current.has(id)) return current
  const next = new Set(current)
  next.delete(id)
  return next
}

// Un broadcast vient d'un pair, donc non fiable : on vérifie la forme avant de l'appliquer.
const isUpdateEvent = (payload: unknown): payload is MessageUpdateEvent => {
  const e = payload as Partial<MessageUpdateEvent> | null
  return typeof e?.id === 'string' && typeof e.content === 'string' && typeof e.editedAt === 'string'
}
const isDeleteEvent = (payload: unknown): payload is MessageDeleteEvent =>
  typeof (payload as Partial<MessageDeleteEvent> | null)?.id === 'string'

// L'édition la plus récente gagne (ISO 8601 : l'ordre lexicographique est l'ordre chronologique)
const withPatch = (
  current: Record<string, MessagePatch>,
  { id, ...patch }: MessageUpdateEvent
): Record<string, MessagePatch> =>
  !current[id] || current[id].editedAt < patch.editedAt ? { ...current, [id]: patch } : current

const withDeleted = (current: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  current.has(id) ? current : new Set(current).add(id)

export function useRealtimeChat({ channelId, user, enabled = true }: UseRealtimeChatProps) {
  // Instance stable : supabase figure dans les deps de l'effet d'abonnement
  const [supabase] = useState(() => createClient())
  const [messages, setMessages] = useState<RealtimeMessage[]>([])
  // Surcouches d'édition et pierres tombales : valables pour toutes les sources de messages
  const [patches, setPatches] = useState<Record<string, MessagePatch>>({})
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [channel, setChannel] = useState<ReturnType<typeof supabase.channel> | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  // Incrémenté à chaque RE-connexion (pas la première) : les événements émis pendant la
  // coupure sont perdus, l'appelant resynchronise alors depuis le serveur.
  const [reconnectCount, setReconnectCount] = useState(0)
  const [connectedUsers, setConnectedUsers] = useState<Record<string, PresenceUser>>({})
  // Ids des utilisateurs qui écrivent. Les noms sont résolus par l'appelant via la présence.
  const [typingIds, setTypingIds] = useState<ReadonlySet<string>>(() => new Set())
  // Un minuteur d'expiration par utilisateur : pas de polling, rendu seulement quand ça change
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  // Ref et non state : le throttle ne doit pas provoquer de rendu
  const lastTypingSentRef = useRef(0)

  const presenceKey = user?.id
  const userName = user?.name || ANONYMOUS_NAME

  // L'abonnement ne dépend que de channelId et de l'id : si le parent recrée l'objet `user`
  // à chaque rendu, le canal ne se réabonne pas (et ne vide pas les messages).
  // Déclaré AVANT l'effet d'abonnement pour que la ref soit à jour quand il s'exécute.
  const userRef = useRef(user)
  useEffect(() => {
    userRef.current = user
  }, [user])

  useEffect(() => {
    // `enabled` faux : pas d'abonnement. Le nettoyage de l'exécution précédente a déjà retiré
    // le canal et vidé l'état ; la réactivation relance un abonnement complet.
    if (!presenceKey || !enabled) return

    let wasSubscribed = false

    const timers = typingTimers.current

    const clearTyping = (id: string) => {
      const timer = timers.get(id)
      if (timer) clearTimeout(timer)
      timers.delete(id)
      setTypingIds((current) => withoutId(current, id))
    }

    const newChannel = supabase.channel(channelId, {
      config: {
        presence: {
          key: presenceKey,
        },
      },
    })

    newChannel
      .on('presence', { event: 'sync' }, () => {
        const newState = newChannel.presenceState<PresenceUser>()

        // Grouper par userId pour éviter les doublons (même utilisateur sur plusieurs appareils)
        const usersByUserId = new Map<string, PresenceUser>()

        Object.entries(newState).forEach(([, values]) => {
          const userInfo: PresenceUser = values[0]
          if (!userInfo?.id) return

          const existingUser = usersByUserId.get(userInfo.id)

          // Garder la connexion la plus récente (basée sur online_at)
          if (!existingUser) {
            usersByUserId.set(userInfo.id, userInfo)
          } else {
            const existingTime = existingUser.online_at
              ? new Date(existingUser.online_at as string).getTime()
              : 0
            const newTime = userInfo.online_at
              ? new Date(userInfo.online_at as string).getTime()
              : 0

            if (newTime > existingTime) {
              usersByUserId.set(userInfo.id, userInfo)
            }
          }
        })

        // Convertir la Map en Record indexé par userId
        setConnectedUsers(Object.fromEntries(usersByUserId) as Record<string, PresenceUser>)
      })
      .on('broadcast', { event: EVENT_MESSAGE_TYPE }, ({ payload }) => {
        // Le payload vient d'un pair : on normalise pour respecter le type
        const received = payload as ReceivedMessage
        if (received.user?.id) clearTyping(received.user.id)
        setMessages((current) => [
          ...current,
          {
            ...received,
            parentId: received.parentId ?? null,
            editedAt: received.editedAt ?? null,
            user: {
              id: received.user?.id ?? null,
              name: received.user?.name || ANONYMOUS_NAME,
            },
          },
        ])
      })
      .on('broadcast', { event: EVENT_UPDATE }, ({ payload }) => {
        if (isUpdateEvent(payload)) setPatches((current) => withPatch(current, payload))
      })
      .on('broadcast', { event: EVENT_DELETE }, ({ payload }) => {
        if (isDeleteEvent(payload)) setDeletedIds((current) => withDeleted(current, payload.id))
      })
      .on('broadcast', { event: EVENT_TYPING }, ({ payload }) => {
        if (!isTypingEvent(payload) || payload.id === presenceKey) return
        const { id, typing } = payload

        if (!typing) return clearTyping(id)

        const previous = timers.get(id)
        if (previous) clearTimeout(previous)
        setTypingIds((current) => (current.has(id) ? current : new Set(current).add(id)))
        timers.set(id, setTimeout(() => clearTyping(id), TYPING_EXPIRE_MS))
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setIsConnected(true)
          if (wasSubscribed) setReconnectCount((count) => count + 1)
          wasSubscribed = true

          const current = userRef.current
          // Si user est fourni, tracker avec toutes les données de PresenceUser
          if (current) {
            newChannel.track({
              id: current.id,
              name: current.name,
              email: current.email,
              role: current.role,
              avatar_url: current.avatar_url,
              function: current.function,
              status: current.status,
              online_at: new Date().toISOString(),
            })
          } else {
            // Fallback si user n'est plus fourni
            newChannel.track({ id: presenceKey, name: ANONYMOUS_NAME })
          }
        } else {
          setIsConnected(false)
          setConnectedUsers({})
        }
      })

    setChannel(newChannel)

    return () => {
      newChannel.untrack()
      supabase.removeChannel(newChannel)
      // Reset au changement de canal (ou démontage) : rien de l'ancien canal ne subsiste
      setChannel(null)
      setIsConnected(false)
      setReconnectCount(0)
      setMessages([])
      setPatches({})
      setDeletedIds(new Set())
      timers.forEach(clearTimeout)
      timers.clear()
      lastTypingSentRef.current = 0
      setTypingIds(new Set())
      setConnectedUsers({})
    }
  }, [channelId, presenceKey, supabase, enabled])

  const sendMessage = useCallback(
    async ({ content, id, createdAt, parentId }: SendRealtimeMessageInput) => {
      if (!channel || !isConnected || !presenceKey) return

      const message: RealtimeMessage = {
        id,
        content,
        parentId: parentId ?? null,
        editedAt: null,
        user: {
          id: presenceKey,
          name: userName,
        },
        createdAt,
      }

      // Copie locale immédiate (dédupliquée avec la version persistée à l'affichage)
      setMessages((current) => [...current, message])

      await channel.send({
        type: 'broadcast',
        event: EVENT_MESSAGE_TYPE,
        payload: message,
      })

      return id // Retourner l'ID pour confirmation
    },
    [channel, isConnected, presenceKey, userName]
  )

  // À appeler APRÈS le succès serveur : personne ne voit une modification absente de la base.
  // La surcouche locale s'applique toujours (la base est déjà à jour) ; seule la diffusion
  // dépend de la connexion. Nécessaire aussi pour l'auteur : un message qu'il a envoyé vit
  // encore dans `messages` (copie temps réel) et ne doit pas réapparaître avec l'ancien texte.
  const publishEdit = useCallback(
    async (event: MessageUpdateEvent) => {
      setPatches((current) => withPatch(current, event))
      if (!channel || !isConnected) return
      await channel.send({ type: 'broadcast', event: EVENT_UPDATE, payload: event })
    },
    [channel, isConnected]
  )

  const publishDelete = useCallback(
    async (id: string) => {
      setDeletedIds((current) => withDeleted(current, id))
      if (!channel || !isConnected) return
      await channel.send({
        type: 'broadcast',
        event: EVENT_DELETE,
        payload: { id } satisfies MessageDeleteEvent,
      })
    },
    [channel, isConnected]
  )

  // typing: true est limité à un envoi toutes les TYPING_THROTTLE_MS ; typing: false (envoi du
  // message, champ vidé) part tout de suite, mais seulement si un « écrit » avait été annoncé.
  const notifyTyping = useCallback(
    (typing: boolean) => {
      if (!channel || !isConnected || !presenceKey) return

      if (typing) {
        const now = Date.now()
        if (now - lastTypingSentRef.current < TYPING_THROTTLE_MS) return
        lastTypingSentRef.current = now
      } else {
        if (lastTypingSentRef.current === 0) return
        lastTypingSentRef.current = 0
      }

      // Éphémère : un échec n'a aucune conséquence, on ne le remonte pas
      void channel.send({
        type: 'broadcast',
        event: EVENT_TYPING,
        payload: { id: presenceKey, typing } satisfies TypingEvent,
      })
    },
    [channel, isConnected, presenceKey]
  )

  return {
    messages,
    patches,
    deletedIds,
    typingIds,
    notifyTyping,
    sendMessage,
    publishEdit,
    publishDelete,
    isConnected,
    reconnectCount,
    connectedUsers,
  }
}
```

## `apps/web/src/hooks/chat/useChat.ts`

```ts
// src/hooks/chat/useChat.ts
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useRealtimeChat, type RealtimeMessage } from '@/hooks/chat/use-realtime-chat'
import { useOnline } from '@/hooks/chat/useOnline'
import { ANONYMOUS_NAME } from '@/hooks/chat/constants'
import { useChannelMute } from '@/hooks/chat/useChannelMute'
import type { ChatMessage, MessageStatus, ReplyPreview } from '@/hooks/chat/types'
import { useMessages } from '@/hooks/data/messages/useMessages'
import { mapMessages, mapReplySnapshots, resolveReplyTo } from '@/hooks/chat/utils'
import { truncatePreview } from '@/services/message/utils'
import type { PresenceUser } from '@attendancy/user'
import { useChatSync, useChatSyncState, registerRealtimeSender } from '@/modules/chat'

interface UseChatProps {
  channelId: string
  user?: PresenceUser
  onMessage?: (messages: ChatMessage[]) => void
}

export const useChat = ({
  channelId,
  user,
  onMessage,
}: UseChatProps) => {
  const [newMessage, setNewMessage] = useState('')
  // Le canal est mémorisé : une réponse commencée dans un autre
  // canal est ignorée et ne part jamais avec un parent étranger.
  const [replyTarget, setReplyTarget] = useState<{ id: string; channelId: string } | null>(null)
  const replyToId = replyTarget?.channelId === channelId ? replyTarget.id : null

  // Sourdine des notifications push, mémorisée par canal sur cet appareil
  const { isMuted, toggleMute } = useChannelMute(channelId)

  // Synchronisation offline / LAN
  const sync = useChatSync()
  const { outbox: outboxItems, inbox: inboxEnvelopes } = useChatSyncState(channelId)

  // Données persistées depuis la base de données
  const {
    data,
    update: updateMessageEntity,
    delete: deleteMessageEntity,
    refetch: refetchMessages,
    loading,
    hasMore,
    loadOlder,
    loadUntil,
    isLoadingOlder,
  } = useMessages({
    channelId,
    user, // identité de l'expéditeur, pour reconstruire le message dans le cache
    staleTime: 30_000,
  })

  // « En ligne » : réseau présent ET Internet non coupé par l'utilisateur
  const online = useOnline()

  // Communication en temps réel : coupée hors ligne (aucune connexion à tenter)
  const {
    messages: realtimeMessages,
    patches,
    deletedIds,
    sendMessage: sendRealtimeMessage,
    publishEdit,
    publishDelete,
    isConnected,
    reconnectCount,
    connectedUsers,
    typingIds,
    notifyTyping,
  } = useRealtimeChat({ channelId, user, enabled: online })

  // Le moteur (hors React) diffuse via le hook temps réel de CE canal
  useEffect(() => registerRealtimeSender(channelId, sendRealtimeMessage), [channelId, sendRealtimeMessage])

  // Un message de pair déjà confirmé par le serveur n'a plus besoin de sa copie « non vérifiée »
  useEffect(() => {
    if (!sync || inboxEnvelopes.length === 0 || !data?.items?.length) return
    const persistedIds = new Set(data.items.map((m) => m.id))
    const done = inboxEnvelopes.filter((e) => persistedIds.has(e.id)).map((e) => e.id)
    if (done.length) void sync.confirm(done)
  }, [sync, inboxEnvelopes, data?.items])

  // Après une reconnexion, les éditions / suppressions émises pendant la coupure sont perdues :
  // on resynchronise la fenêtre récente depuis le serveur (reconcileMessages préserve l'historique).
  useEffect(() => {
    if (reconnectCount > 0) void refetchMessages()
  }, [reconnectCount, refetchMessages])

  // Retour en ligne (réseau revenu ou Internet réactivé) : le canal temps réel repart de zéro
  // (reconnectCount aussi), donc la reconnexion ci-dessus ne se déclenche pas. On resynchronise
  // ici : sans cela, une édition ou suppression faite pendant la coupure n'apparaîtrait qu'à
  // l'expiration du staleTime des messages.
  const wasOnline = useRef(online)
  useEffect(() => {
    if (online && !wasOnline.current) void refetchMessages()
    wasOnline.current = online
  }, [online, refetchMessages])

  // Fusion : persisté > temps réel > pair non vérifié > envoi local (le premier rencontré gagne, par id).
  // Les pierres tombales et les éditions s'appliquent ensuite à toutes les sources.
  const messages = useMemo<ChatMessage[]>(() => {
    const persisted = data?.items ? mapMessages(data.items) : []

    const pending: RealtimeMessage[] = outboxItems
      .filter((item) => item.channelId === channelId)
      .map((item) => ({
        id: item.id,
        content: item.content,
        parentId: item.parentId,
        createdAt: item.createdAt,
        editedAt: null,
        user: { id: user?.id ?? null, name: user?.name || ANONYMOUS_NAME },
      }))

    // Messages de pairs (LAN) pas encore confirmés par le serveur
    const unverified: RealtimeMessage[] = inboxEnvelopes
      .filter((env) => env.channelId === channelId)
      .map((env) => ({
        id: env.id,
        content: env.content,
        parentId: env.parentId ?? null,
        createdAt: env.createdAt,
        editedAt: null,
        user: { id: env.authorId, name: env.authorName || ANONYMOUS_NAME },
      }))

    // Priorité par id : persisté > temps réel > pair non vérifié > envoi local
    type Source = 'persisted' | 'realtime' | 'inbox' | 'outbox'
    const merged = new Map<string, RealtimeMessage>()
    const sources = new Map<string, Source>()
    const add = (list: RealtimeMessage[], source: Source) => {
      for (const message of list) {
        if (merged.has(message.id)) continue
        merged.set(message.id, message)
        sources.set(message.id, source)
      }
    }
    add(persisted, 'persisted')
    add(realtimeMessages, 'realtime')
    add(unverified, 'inbox')
    add(pending, 'outbox')
    const failedIds = new Set(outboxItems.filter((i) => i.status === 'failed').map((i) => i.id))

    const snapshots = mapReplySnapshots(data?.items)

    // Éditions appliquées AVANT le filtre : un parent supprimé garde ainsi son auteur connu
    const patched = [...merged.values()].map((message) => {
      const patch = patches[message.id]
      return patch && (!message.editedAt || message.editedAt < patch.editedAt)
        ? { ...message, content: patch.content, editedAt: patch.editedAt }
        : message
    })
    const loadedById = new Map(patched.map((message) => [message.id, message]))

    return patched
      .filter((message) => !deletedIds.has(message.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((message) => {
        const source = sources.get(message.id)
        const status: MessageStatus =
          source === 'outbox'
            ? failedIds.has(message.id)
              ? 'failed'
              : 'pending'
            : source === 'inbox'
              ? 'unverified'
              : 'sent'

        return {
          ...message,
          isOwn: !!user?.id && message.user.id === user.id,
          status,
          replyTo: resolveReplyTo(message.parentId, loadedById, snapshots, deletedIds),
        }
      })
  }, [data?.items, realtimeMessages, outboxItems, inboxEnvelopes, patches, deletedIds, channelId, user?.id, user?.name])

  // Aperçu du bandeau : dérivé des messages affichés, donc à jour si le parent est édité
  const replyingTo = useMemo<ReplyPreview | null>(() => {
    const target = replyToId ? messages.find((m) => m.id === replyToId) : undefined
    return target
      ? {
        id: target.id,
        authorName: target.user.name,
        content: truncatePreview(target.content),
        state: 'available',
      }
      : null
  }, [replyToId, messages])

  const startReply = useCallback(
    (messageId: string) => {
      const target = messages.find((m) => m.id === messageId)
      if (!target || target.status === 'failed') return
      setReplyTarget({ id: messageId, channelId })
    },
    [messages, channelId]
  )

  const cancelReply = useCallback(() => setReplyTarget(null), [])

  // Parent supprimé pendant la rédaction : on abandonne la réponse plutôt que de la laisser échouer
  useEffect(() => {
    if (!replyTarget) return
    if (replyTarget.channelId !== channelId) return setReplyTarget(null) // changement de canal : silencieux
    if (!messages.some((m) => m.id === replyTarget.id)) {
      setReplyTarget(null)
      toast.info("Le message auquel vous répondiez n'est plus disponible")
    }
  }, [replyTarget, channelId, messages])

  // Filtrer les autres utilisateurs (exclure l'utilisateur actuel)
  const otherUsers = useMemo(() => {
    if (!user?.id) return []
    return Object.values(connectedUsers).filter(
      (connectedUser) => connectedUser.id && connectedUser.id !== user.id
    )
  }, [connectedUsers, user?.id])

  // Chaque modification du champ annonce (ou retire) « en train d'écrire »
  const updateNewMessage = useCallback(
    (value: React.SetStateAction<string>) => {
      setNewMessage((prev) => {
        const next = typeof value === 'function' ? value(prev) : value
        notifyTyping(next.trim().length > 0)
        return next
      })
    },
    [notifyTyping]
  )

  const typingUsers = useMemo(
    () =>
      [...typingIds]
        .map((id) => connectedUsers[id])
        .filter((u): u is PresenceUser => !!u),
    [typingIds, connectedUsers]
  )

  const sendMessage = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      const content = newMessage.trim()
      // Plus de garde `isConnected` : l'envoi marche hors ligne, l'outbox est persistante
      if (!content || !sync) return

      setNewMessage('')
      notifyTyping(false)
      setReplyTarget(null)
      await sync.engine.send({ channelId, content, parentId: replyToId })
    },
    [newMessage, sync, channelId, replyToId, notifyTyping]
  )

  const retryMessage = useCallback(
    (id: string, { withoutReply = false }: { withoutReply?: boolean } = {}) =>
      sync?.engine.retry(id, withoutReply ? { parentId: null } : undefined),
    [sync]
  )

  const discardMessage = useCallback((id: string) => sync?.engine.discard(id), [sync])

  // Édition : le serveur d'abord (seul l'auteur est autorisé, contrôlé côté serveur),
  // puis diffusion aux autres. isOwn ne sert qu'à afficher ou non le bouton.
  // Retourne false en cas d'échec (le toast d'erreur est déjà affiché par useCrudEntity).
  const editMessage = useCallback(
    async (id: string, content: string) => {
      try {
        // useCrudEntity expose mutateAsync : un seul objet { id, data }
        const updated = await updateMessageEntity?.({ id, data: { content } })
        if (!updated) return false

        // editedAt posé par le serveur : référence pour départager deux éditions croisées.
        // Absent = rien n'a changé côté serveur, rien à diffuser.
        if (updated.editedAt) {
          publishEdit({
            id,
            content: updated.content ?? content, // texte validé (trim) par le serveur
            editedAt: new Date(updated.editedAt).toISOString(),
          }).catch((error) => console.error('Erreur lors de la diffusion de l\'édition:', error))
        }
        return true
      } catch {
        return false
      }
    },
    [updateMessageEntity, publishEdit]
  )

  const deleteMessage = useCallback(
    async (id: string) => {
      try {
        await deleteMessageEntity?.(id)
      } catch {
        return false
      }

      publishDelete(id).catch((error) =>
        console.error('Erreur lors de la diffusion de la suppression:', error)
      )
      return true
    },
    [deleteMessageEntity, publishDelete]
  )

  // Notifier le parent lorsque les messages changent
  useEffect(() => {
    if (onMessage) {
      onMessage(messages)
    }
  }, [messages, onMessage])

  return {
    // État
    messages,
    newMessage,
    setNewMessage: updateNewMessage,
    replyingTo,
    startReply,
    cancelReply,
    isConnected,
    loading,
    connectedUsers,
    typingUsers,
    otherUsers,

    // Historique
    hasMore,
    loadOlderMessages: loadOlder,
    jumpToMessage: loadUntil,
    isLoadingOlder,

    // Actions
    sendMessage,
    retryMessage,
    discardMessage,
    editMessage,
    deleteMessage,

    // Utilitaires
    userName: user?.name || ANONYMOUS_NAME,
    hasOtherUsers: otherUsers.length > 0,
    isMuted,
    toggleMute,
  }
}
```

## `apps/web/src/modules/chat/ChatSyncProvider.tsx`

```tsx
//apps\web\src\modules\chat\ChatSyncProvider.tsx
'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { onlineManager, useQueryClient } from '@tanstack/react-query'
import {
  createChatSync,
  createInbox,
  createLanTransport,
  createOutbox,
  decodePairing,
  encodePairing,
  type ChatSync,
  type Envelope,
  type Inbox,
  type InboxRecord,
  type Outbox,
  type OutboxItem,
  type Pairing,
  type SendResult,
  type TransportStatus,
  type WebSocketCtor,
} from '@attendancy/chat'
import { idbStore } from '@attendancy/chat/idb'
import { createMessageAction } from '@/services/message/actions'
import { MESSAGE } from '@/services/message/policy'
import { ERROR_CODES } from '@/config/constants'
import { notifyChannelMembersAction } from '@/services/notification'
import { messageEntityPatch, mapMessageUser } from '@/hooks/data/messages/utils'
import type { PresenceUser } from '@attendancy/user'
import { insertMessage } from './cache'
import { broadcastSent } from './realtime-registry'

const LAN_KEY = 'attendancy-chat-lan'
export type LanState = {
  status: TransportStatus
  // Code du relais (bad_token, not_member...) ou local : `unsupported`, `insecure_context`,
  // `no_channels` (aucun canal connu au moment de la connexion : la séance reprend toute seule
  // quand la liste arrive). LanPanel doit avoir un libellé pour chacun.
  failure: string | null
  pairing: Pairing | null
  omitted: number // messages plus anciens non reçus au dernier welcome (0 = historique complet)
}
const LAN_IDLE: LanState = { status: 'idle', failure: null, pairing: null, omitted: 0 }

type SavedLan = { link: string; channels?: string[] }
const MAX_SAVED_CHANNELS = 64

function saveLan(p: Pairing, channels: string[] | null) {
  try {
    const value: SavedLan = { link: encodePairing(p), ...(channels ? { channels } : {}) }
    sessionStorage.setItem(LAN_KEY, JSON.stringify(value))
  } catch {
    /* indisponible */
  }
}

function loadLan(): { pairing: Pairing; channels: string[] | null } | null {
  try {
    const raw = sessionStorage.getItem(LAN_KEY)
    if (!raw) return null
    let link = raw // ancien format : le lien seul
    let channels: string[] | null = null
    if (raw.startsWith('{')) {
      const saved = JSON.parse(raw) as Partial<SavedLan>
      link = String(saved.link ?? '')
      if (Array.isArray(saved.channels)) {
        channels = saved.channels.filter((c): c is string => typeof c === 'string').slice(0, MAX_SAVED_CHANNELS)
      }
    }
    const pairing = decodePairing(link) // revalide format et hôte local
    return pairing ? { pairing, channels: channels?.length ? channels : null } : null
  } catch {
    return null
  }
}

type Ctx = {
  engine: ChatSync
  outbox: Outbox
  inbox: Inbox
  version: number // incrémenté à chaque changement d'outbox ou d'inbox
  lan: LanState
  confirm: (ids: string[]) => Promise<void>
  connectLan: (p: Pairing, opts?: { channels?: string[] }) => void
  disconnectLan: () => void
}

const ChatSyncContext = createContext<Ctx | null>(null)
export const useChatSync = () => useContext(ChatSyncContext)

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms)
    ),
  ])

// Codes d'erreur transitoires : le message reste pending et sera rejoué automatiquement
const RETRYABLE_CODES = new Set<string>([
  ERROR_CODES.UNAUTHORIZED, // token expiré après une session hors-ligne prolongée
  ERROR_CODES.SERVER, // panne réseau/serveur temporaire
  ...(MESSAGE.RETRYABLE_CODES as readonly string[]), // ex: PARENT_MISSING
])

export function ChatSyncProvider({
  user,
  channelIds,
  webSocketImpl,
  children,
}: {
  user: PresenceUser
  channelIds: string[]
  // Client WebSocket du LAN. Absent = celui du navigateur. L'app Tauri passe l'adaptateur du
  // plugin : le WebSocket du navigateur n'est pas fiable pour ws:// vers un appareil local.
  webSocketImpl?: WebSocketCtor
  children: ReactNode
}) {
  const queryClient = useQueryClient()
  const [version, setVersion] = useState(0)
  const [lan, setLan] = useState<LanState>(LAN_IDLE)
  const [ctx, setCtx] = useState<Omit<Ctx, 'version' | 'lan'> | null>(null)
  const userRef = useRef(user)
  const channelsRef = useRef(channelIds)
  const webSocketRef = useRef(webSocketImpl)
  const resumeRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    userRef.current = user
    channelsRef.current = channelIds
    webSocketRef.current = webSocketImpl
  })

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    // Inbox propre à chaque compte : les messages de pairs ne se retrouvent pas chez le suivant
    const inbox = createInbox({
      store: idbStore<InboxRecord>(
        `attendancy-chat-inbox:${user.id}`
      ),
    })
    const outbox = createOutbox({
      store: idbStore<OutboxItem>('attendancy-chat-outbox'),
      userId: user.id,
      crossTab: true,
    })

    // Hors ligne ou Internet coupé par l'utilisateur : createMessageAction rejette une erreur
    // réseau (api.ts), le moteur laisse alors les messages en attente, sans requête.
    const sendToServer = async (item: OutboxItem): Promise<SendResult> => {
      const vars = {
        id: item.id,
        channelId: item.channelId,
        content: item.content,
        parentId: item.parentId,
        createdAt: item.createdAt,
      }
      // Exception (réseau KO, délai dépassé) = reste pending. Un renvoi est idempotent côté serveur.
      const res = await withTimeout(createMessageAction(vars), 20_000)
      if (!('data' in res) || !res.data) {
        const code = 'code' in res && res.code ? String(res.code) : ''
        return {
          error: ('error' in res && res.error) || 'Refusé',
          retryable: RETRYABLE_CODES.has(code),
        }
      }
      // Cache AVANT de rendre la main : le moteur vide l'outbox juste après, sans clignotement
      const { created: _created, ...server } = res.data
      insertMessage(queryClient, item.channelId, {
        ...(mapMessageUser(userRef.current) ?? {}),
        ...messageEntityPatch(vars),
        ...server,
      } as { id: string })
      return { data: res.data }
    }

    // Source unique des canaux actifs : hello, known, acceptsChannel et envoi aux pairs. Les canaux
    // imposés par connectLan (profil métier) priment sur la liste du provider, utilisée en repli.
    let imposed: string[] | null = null
    const activeChannels = () => imposed ?? channelsRef.current

    const engine = createChatSync({
      userId: user.id,
      userName: user.name ?? null,
      outbox,
      inbox,
      sendToServer,
      onChange: bump,
      acceptsChannel: (id) => activeChannels().includes(id),
      // Une seule fois par message retiré de l'outbox : diffusion temps réel avec la date officielle, puis notification push.
      // S'exécute à chaque onSent (y compris en cas de rejeu avec created: false si l'ack précédent s'était perdu).
      onSent: (item, data) => {
        const { createdAt } = (data ?? {}) as { createdAt?: string | Date }
        const createdAtIso = createdAt ? new Date(createdAt).toISOString() : item.createdAt
        void broadcastSent(item.channelId, {
          id: item.id,
          content: item.content,
          parentId: item.parentId,
          createdAt: createdAtIso,
        })?.catch(() => {})
        notifyChannelMembersAction({
          channelId: item.channelId,
          messageId: item.id,
        }).catch(() => {})
      },
    })

    const forget = () => {
      try {
        sessionStorage.removeItem(LAN_KEY)
      } catch {
        /* indisponible */
      }
    }

    let detachLan: (() => void) | undefined
    const connectLan = (p: Pairing, opts?: { channels?: string[] }) => {
      detachLan?.()
      detachLan = undefined // sans cela, resume() croirait une séance encore active
      imposed = opts?.channels?.length ? [...opts.channels] : null

      // Même garde que resume() : sans canal, le relais refuserait le hello (not_member, définitif)
      // et la séance serait effacée à tort. On la mémorise : resume() la reprendra à l'arrivée de la liste.
      const channels = activeChannels()
      if (!channels.length) {
        saveLan(p, imposed)
        setLan({ status: 'closed', failure: 'no_channels', pairing: p, omitted: 0 })
        return
      }

      // Sauvegardée AVANT attach : un refus immédiat (`unsupported`) appelle forget() pendant
      // attach, et ce forget() doit avoir le dernier mot.
      saveLan(p, imposed)

      const transport = createLanTransport({
        url: p.url,
        token: p.token,
        userId: user.id,
        name: userRef.current.name,
        channels,
        known: () => inbox.knownIds(activeChannels()),
        WebSocketImpl: webSocketRef.current,
      })
      // Abonné AVANT attach : le premier « connecting » n'est pas manqué
      const offStatus = transport.onStatus((status) => {
        const failure = transport.failure?.() ?? null
        if (failure) {
          forget() // un code refusé ne doit pas être rejoué au rechargement
          imposed = null // la séance est morte : les canaux imposés ne filtrent plus rien
        }
        setLan({ status, failure, pairing: p, omitted: transport.omitted?.() ?? 0 })
      })
      const detach = engine.attach(transport)
      detachLan = () => {
        offStatus()
        detach()
      }
      // État réel du transport (un refus synchrone a déjà posé sa cause), jamais écrasé par du neuf
      setLan({
        status: transport.status(),
        failure: transport.failure?.() ?? null,
        pairing: p,
        omitted: transport.omitted?.() ?? 0,
      })
    }

    const disconnectLan = () => {
      detachLan?.()
      detachLan = undefined
      imposed = null
      forget()
      setLan(LAN_IDLE)
    }

    const offOutbox = outbox.subscribe(bump)
    // Retour en ligne (réseau revenu OU Internet réactivé par l'utilisateur) : envoi immédiat de
    // l'outbox, sans attendre le minuteur du moteur. onlineManager remplace l'écouteur `online`
    // du navigateur : il intègre l'interrupteur Internet.
    const offOnline = onlineManager.subscribe((online) => {
      if (online) void engine.flush()
    })
    engine.start() // envoie aussi ce qui attendait avant la fermeture de l'app

    // Reprise après rechargement. Sans aucun canal (démarrage à froid, liste pas encore chargée),
    // le relais refuserait le hello (not_member, définitif) : on attend que la liste arrive.
    const resume = () => {
      if (detachLan) return
      const saved = loadLan()
      if (!saved || !(saved.channels ?? channelsRef.current).length) return
      connectLan(saved.pairing, saved.channels ? { channels: saved.channels } : undefined)
    }
    resumeRef.current = resume
    resume()

    setCtx({
      engine,
      outbox,
      inbox,
      connectLan,
      disconnectLan,
      confirm: async (ids) => {
        await inbox.confirm(ids)
        bump()
      },
    })
    return () => {
      resumeRef.current = null
      offOnline()
      offOutbox()
      detachLan?.()
      engine.stop()
      outbox.close()
      setLan(LAN_IDLE)
      setCtx(null)
    }
  }, [user.id, queryClient]) // userRef/channelsRef : valeurs courantes, sans recréer le moteur

  // La liste des canaux arrive après le montage : reprise d'une séance locale en attente
  useEffect(() => {
    resumeRef.current?.()
  }, [channelIds.length])

  return (
    <ChatSyncContext.Provider value={ctx ? { ...ctx, version, lan } : null}>
      {children}
    </ChatSyncContext.Provider>
  )
}
```

## `apps/chat/src/lan/InternetSwitch.tsx` (nouveau)

```tsx
//apps\chat\src\lan\InternetSwitch.tsx
import { setInternetEnabled, useInternetEnabled } from '@attendancy/cache'
import { card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'

// Interrupteur Internet : coupe les requêtes de l'application (serveur, Supabase, temps réel),
// pas le réseau local. Contrôle natif : une case à cocher avec le rôle « switch ».
export function InternetSwitch() {
  const enabled = useInternetEnabled()

  return (
    <section aria-labelledby="lan-internet" className={cn(card.soft, 'flex flex-col gap-2')}>
      <h2 id="lan-internet" className={typography.h6}>
        Internet
      </h2>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) => setInternetEnabled(e.target.checked)}
          className="size-4"
        />
        <span className={cn(typography.small, 'font-medium')}>
          Utiliser Internet : {enabled ? 'activé' : 'désactivé'}
        </span>
      </label>
      <p className={cn(typography.xsmall, 'text-foreground/70')}>
        {enabled
          ? "L'application échange avec le serveur comme d'habitude."
          : "Mode hors ligne : l'application n'envoie plus aucune requête au serveur. Le chat en ligne garde ses messages en attente et les envoie au retour d'Internet. Le salon local n'est pas concerné."}
      </p>
      <p className={cn(typography.xsmall, 'text-foreground/60')}>
        Cet interrupteur coupe l&apos;application, pas l&apos;appareil : le système ou une autre application peuvent
        encore utiliser Internet.
      </p>
    </section>
  )
}
```

## `apps/chat/src/lan/LanPage.tsx`

```tsx
//apps\chat\src\lan\LanPage.tsx
import { useEffect, useState, type FormEvent } from 'react'
import { useAuthUser } from '@attendancy/auth'
import { describeLan } from '@attendancy/ui'
import { button, card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { ROOM_PORT } from './constants'
import { InternetSwitch } from './InternetSwitch'
import { LanInspector } from './LanInspector'
import { LanTimeline } from './LanTimeline'
import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
import { canHost, lanSession, type LanSessionState } from './session'
import { useLanSession, useRoomState } from './useLan'

// Page /lan : le salon LAN seul, sans le chat en ligne. Hors du layout `_app` : ni
// ChatSyncProvider, ni liste de canaux, ni outbox. Elle ne demande aucune session.

const FIELD =
  'h-9 w-full rounded-md border border-foreground/20 bg-background px-3 text-sm disabled:opacity-60'

export function LanPage() {
  const user = useAuthUser()
  const session = useLanSession()
  const room = useRoomState(session.room)

  // Le compte ne fournit que le nom proposé : l'identité du salon est celle de l'appareil
  const accountName = user && 'name' in user ? ((user as { name?: string | null }).name ?? null) : null
  const [name, setName] = useState(() => initialName(accountName))
  const [address, setAddress] = useState(() => readLastAddress() ?? '')

  // Reprise : relais du salon resté ouvert (rechargement), ou séance /local qui l'occupe
  useEffect(() => {
    void lanSession.inspect(resolveIdentity(name))
    // une seule fois à l'ouverture de la page : le nom choisi ensuite ne relance rien
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const view = describeLan(room?.status ?? 'idle', room?.failure ?? null)

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className={typography.h5}>Réseau local</h1>
          <p role="status" className={cn(typography.small, 'flex items-center gap-2 font-medium')}>
            <span
              aria-hidden
              className={cn(
                'inline-block size-2.5 shrink-0 rounded-full border-2',
                view.tone === 'on' && 'border-primary bg-primary',
                view.tone === 'wait' && 'border-dashed border-foreground/60',
                view.tone === 'error' && 'border-destructive bg-destructive',
                view.tone === 'off' && 'border-foreground/60',
              )}
            />
            {view.label}
          </p>
        </div>
        {view.detail && (
          <p role="alert" className={cn(typography.small, 'text-destructive')}>
            {view.detail}
          </p>
        )}

        <InternetSwitch />

        <Controls
          session={session}
          name={name}
          onName={setName}
          address={address}
          onAddress={setAddress}
        />

        <LanTimeline messages={room?.messages ?? []} onRetry={(id) => void lanSession.retry(id)} />
        <Composer disabled={!session.room} />
      </div>

      <LanInspector session={session} room={room} />
    </div>
  )
}

function Controls({
  session,
  name,
  onName,
  address,
  onAddress,
}: {
  session: LanSessionState
  name: string
  onName: (name: string) => void
  address: string
  onAddress: (address: string) => void
}) {
  const active = session.phase === 'active'
  const busy = session.phase === 'starting'

  function join(e: FormEvent) {
    e.preventDefault()
    lanSession.join(resolveIdentity(name), address)
  }

  return (
    <section aria-labelledby="lan-config" className={cn(card.soft, 'flex flex-col gap-4')}>
      <h2 id="lan-config" className={typography.h6}>
        Configuration
      </h2>

      <label className="flex flex-col gap-1">
        <span className={cn(typography.small, 'font-medium')}>Nom affiché</span>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          disabled={active || busy}
          maxLength={100}
          className={FIELD}
        />
        <span className={cn(typography.xsmall, 'text-foreground/60')}>
          Déclaré par cet appareil : les autres ne peuvent pas le vérifier.
        </span>
      </label>

      {!active && (
        <>
          {canHost && (
            <div className="flex flex-col gap-2">
              <h3 className={cn(typography.small, 'font-medium')}>Héberger le salon</h3>
              {session.foreignRelay ? (
                <>
                  <p className={cn(typography.small, 'text-foreground/70')}>
                    Une séance ouverte depuis la page Local occupe le relais de cette application. Fermez-la pour
                    ouvrir le salon.
                  </p>
                  <button
                    type="button"
                    onClick={() => void lanSession.closeForeignRelay()}
                    className={cn(button.secondary, 'self-start')}
                  >
                    Fermer la séance Local
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void lanSession.host(resolveIdentity(name))}
                  className={cn(button.primary, 'self-start')}
                >
                  {busy ? 'Ouverture…' : 'Ouvrir le salon'}
                </button>
              )}
            </div>
          )}

          <form onSubmit={join} className="flex flex-col gap-2">
            <h3 className={cn(typography.small, 'font-medium')}>Rejoindre un salon</h3>
            <label className="flex flex-col gap-1">
              <span className={cn(typography.xsmall, 'text-foreground/60')}>
                Adresse de l&apos;hôte (affichée sur son écran)
              </span>
              <input
                value={address}
                onChange={(e) => onAddress(e.target.value)}
                placeholder={`192.168.1.20:${ROOM_PORT}`}
                inputMode="decimal"
                autoComplete="off"
                className={FIELD}
              />
            </label>
            <button type="submit" disabled={busy || !address.trim()} className={cn(button.primary, 'self-start')}>
              Rejoindre
            </button>
          </form>
        </>
      )}

      {active && (
        <div className="flex flex-col gap-2">
          {session.role === 'host' && session.hosting ? (
            <>
              <p className={cn(typography.small, 'text-foreground/70')}>
                Salon ouvert. Les autres appareils, sur le même réseau, saisissent l&apos;une de ces adresses :
              </p>
              <ul className={cn(typography.small, 'flex flex-col gap-1 font-mono')}>
                {session.hosting.addresses.map((a) => (
                  <li key={a} className="select-all">
                    {a}:{session.hosting?.port}
                  </li>
                ))}
              </ul>
              <p className={cn(typography.xsmall, 'text-foreground/60')}>
                Si personne ne parvient à se connecter, autorisez l&apos;application dans le pare-feu Windows
                (réseau privé).
              </p>
            </>
          ) : (
            <p className={cn(typography.small, 'text-foreground/70')}>Salon rejoint : {session.target}</p>
          )}
          <button type="button" onClick={() => void lanSession.leave()} className={cn(button.secondary, 'self-start')}>
            {session.role === 'host' ? 'Fermer le salon' : 'Quitter'}
          </button>
        </div>
      )}

      {session.problem && (
        <p role="alert" className={cn(typography.small, 'text-destructive')}>
          {session.problem.message}
        </p>
      )}
    </section>
  )
}

function Composer({ disabled }: { disabled: boolean }) {
  const [text, setText] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    setText('')
    void lanSession.send(content)
  }

  // Envoyer reste possible hors connexion : le message échoue avec sa raison et se renvoie,
  // ce qui montre précisément ce qui se passe
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? 'Ouvrez ou rejoignez un salon' : 'Écrire un message…'}
        aria-label="Message"
        className={FIELD}
      />
      <button type="submit" disabled={disabled || !text.trim()} className={button.primary}>
        Envoyer
      </button>
    </form>
  )
}
```

## Mutations à faire toi-même

| Casse volontaire | Test qui doit échouer |
|---|---|
| Retirer `onlineManager.setEventListener(() => undefined)` dans `client.ts` | `client.test.ts` : « l'événement online ne le contourne pas » |
| Remplacer `navigator.onLine && isInternetEnabled()` par `navigator.onLine` | `client.test.ts` : coupure et démarrage coupé |
| Retirer le `if (enabled === value) return` de `setInternetEnabled` | `connectivity.test.ts` : « une seule fois » |
| Retirer l'appel `effect(enabled, true)` de `registerInternetEffect` | `connectivity.test.ts` : « applique un effet tout de suite » |

## À vérifier à la main

Seul l'essai sur l'appareil tranche ces points :
- **Zéro requête** : interrupteur coupé, onglet Réseau ouvert, naviguer entre `/channels`, `/local` et `/lan` n'émet aucune requête vers l'API, Supabase ou le temps réel. Le client Supabase d'`apps/web` (`@/utils/supabase/client`) garde son propre renouvellement de jeton, que je n'ai pas coupé : il ne se manifeste que s'il a une session dans `apps/chat`. Dis-moi si tu vois du trafic.
- **Message en attente** : coupé, un message écrit sur `/channels` reste « en attente ». À la réactivation, il part sans attendre les 15 s du minuteur.
- **Démarrage coupé** : relancer l'app avec Internet coupé et un jeton expiré. L'écran de chargement ne s'attarde pas et l'en-tête affiche « hors ligne ».
- **Réactivation** : l'en-tête repasse en ligne, le realtime se reconnecte, et une édition faite pendant la coupure apparaît via le `refetch`.
- **Connexion** : sur un appareil neuf, Internet coupé, la page de login répondra « Email ou mot de passe incorrect » à ce qui est en fait une erreur réseau. C'était déjà le cas hors ligne, et je n'ai pas touché `login.ts`.
- **Le salon `/lan`** n'est pas affecté, ni dans un sens ni dans l'autre.

Reste l'étape 4 (découverte par balise UDP)