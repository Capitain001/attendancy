// src/lib/timing.ts
// Chronométrage de DIAGNOSTIC (temporaire) : actif seulement avec LOG_TIMINGS=1 et jamais en
// production. Hors de ce cas, `timed` exécute simplement la fonction, sans aucun coût.
// Unité : toutes les durées sont en millisecondes (arrondies à l'entier à l'affichage).
export const timingEnabled = process.env.NODE_ENV !== 'production' && process.env.LOG_TIMINGS === '1'

export function logTiming(label: string, duration: number) {
  if (timingEnabled) console.log(`[timing] ${label}: ${Math.round(duration)}ms`)
}

// Mesure une opération asynchrone et journalise sa durée, même si elle échoue.
export async function timed<T>(label: string, run: () => Promise<T>): Promise<T> {
  if (!timingEnabled) return run()
  const start = performance.now()
  try {
    return await run()
  } finally {
    logTiming(label, performance.now() - start)
  }
}
