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
