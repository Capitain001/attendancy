// src/lib/perf.ts
// Mesures de performance du planning (DIAGNOSTIC). Aucun effet tant que l'interrupteur est éteint :
// chaque fonction rend la main aussitôt, sans calcul ni allocation.
//
// Activer      : localStorage.setItem("attendancy:perf", "1")  puis recharger la page
// Résumé       : window.__planningPerf.report()  (n, moyenne, p95, max ; compteurs et cadence)
// Remise à zéro: window.__planningPerf.reset()
// Désactiver   : localStorage.removeItem("attendancy:perf")  puis recharger la page
//
// Unité : toutes les durées sont en millisecondes (documenté ici une seule fois).
// Deux familles de mesures :
// - événement (perfEvent / perfStart / perfTimed) : une ligne `[timing]` en console + une marque
//   « User Timing » visible dans l'onglet Performance du navigateur ;
// - échantillon (perfSample) : agrégé en silence (mesures fréquentes, rendus), lu avec report().
// Limites : le <Profiler> de React est inactif dans un build de production standard (les autres
// mesures marchent partout : web, Tauri, production) ; en développement avec StrictMode, les
// compteurs alimentés pendant un rendu comptent chaque rendu deux fois.

const FLAG_KEY = "attendancy:perf";
// Borne la mémoire : on garde les échantillons les plus récents de chaque mesure.
const MAX_SAMPLES = 500;

function readFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

// Évalué une seule fois au chargement du module : recharger la page après un changement.
export const perfEnabled = readFlag();

const samples = new Map<string, number[]>();
const counters = new Map<string, { n: number; first: number; last: number }>();

const round = (value: number) => Math.round(value * 10) / 10;

function record(label: string, ms: number) {
  const list = samples.get(label) ?? [];
  list.push(ms);
  if (list.length > MAX_SAMPLES) list.shift();
  samples.set(label, list);
}

/** Échantillon agrégé en silence (consulté avec report()). */
export function perfSample(label: string, ms: number) {
  if (!perfEnabled) return;
  record(label, ms);
}

/** Événement : agrégé, écrit en console et marqué dans l'onglet Performance. */
export function perfEvent(label: string, ms: number, detail?: string) {
  if (!perfEnabled) return;
  record(label, ms);
  console.log(`[timing] ${label}: ${round(ms)}ms${detail ? ` (${detail})` : ""}`);
  try {
    performance.measure(label, { start: performance.now() - ms, duration: ms });
  } catch {
    // Navigateur sans options de mesure : la ligne console suffit.
  }
}

const NOOP = () => {};

/** Démarre un chronomètre ; l'appel de la fonction rendue l'arrête et enregistre l'événement. */
export function perfStart(label: string, detail?: string): () => void {
  if (!perfEnabled) return NOOP;
  const t0 = performance.now();
  return () => perfEvent(label, performance.now() - t0, detail);
}

/** Chronomètre une opération asynchrone, même si elle échoue. */
export function perfTimed<T>(label: string, run: () => Promise<T>, detail?: string): Promise<T> {
  if (!perfEnabled) return run();
  const stop = perfStart(label, detail);
  return run().finally(stop);
}

/** Compteur (nombre de rendus, de commits...) avec cadence, sans bruit en console. */
export function perfCount(label: string) {
  if (!perfEnabled) return;
  const now = performance.now();
  const counter = counters.get(label);
  if (counter) {
    counter.n += 1;
    counter.last = now;
  } else {
    counters.set(label, { n: 1, first: now, last: now });
  }
}

function percentile(sorted: number[], p: number) {
  const index = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

export function perfReport() {
  console.table(
    [...samples].map(([label, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const sum = values.reduce((total, value) => total + value, 0);
      return {
        mesure: label,
        n: values.length,
        "moyenne (ms)": round(sum / values.length),
        "p95 (ms)": round(percentile(sorted, 0.95)),
        "max (ms)": round(sorted[sorted.length - 1]),
      };
    }),
  );
  console.table(
    [...counters].map(([label, c]) => ({
      compteur: label,
      n: c.n,
      // Cadence entre le premier et le dernier appel : repère un rendu qui tourne en boucle.
      "par seconde": c.n > 1 ? round(c.n / ((c.last - c.first) / 1000)) : null,
    })),
  );
}

export function perfReset() {
  samples.clear();
  counters.clear();
}

if (perfEnabled) {
  Object.assign(window, { __planningPerf: { report: perfReport, reset: perfReset } });
  console.log("[timing] mesures actives : window.__planningPerf.report() pour le résumé");
}
