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
