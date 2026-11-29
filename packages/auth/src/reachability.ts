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
