// Étudiants retirés par le prof, en attente de la clôture (identifiants de présence uniquement).
// La mémoire fait foi pendant la page ; localStorage permet de survivre à un rechargement.

const EMPTY: ReadonlySet<string> = new Set();
const memory = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();
const storageKey = (listKey: string) => `attendancy:excluded:${listKey}`;

/** Une liste par utilisateur et par séance. */
export const buildExcludedListKey = (userId: string | undefined, scheduleId: string) =>
  `${userId ?? "anonymous"}:${scheduleId}`;

export function getExcludedIds(listKey: string): ReadonlySet<string> {
  const cached = memory.get(listKey);
  if (cached) return cached;
  let ids = EMPTY;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(listKey)) ?? "[]");
    if (Array.isArray(saved)) ids = new Set(saved.filter((id): id is string => typeof id === "string"));
  } catch {
    // Stockage indisponible ou illisible : liste vide.
  }
  memory.set(listKey, ids);
  return ids;
}

function setExcludedIds(listKey: string, ids: ReadonlySet<string>) {
  memory.set(listKey, ids);
  try {
    if (ids.size === 0) localStorage.removeItem(storageKey(listKey));
    else localStorage.setItem(storageKey(listKey), JSON.stringify([...ids]));
  } catch {
    // La liste reste en mémoire jusqu'au rechargement.
  }
  listeners.forEach((notify) => notify());
}

export function toggleExcludedId(listKey: string, attendanceId: string) {
  const next = new Set(getExcludedIds(listKey));
  if (!next.delete(attendanceId)) next.add(attendanceId);
  setExcludedIds(listKey, next);
}

export function clearExcludedIds(listKey: string) {
  setExcludedIds(listKey, EMPTY);
}

export function subscribeExcludedIds(notify: () => void) {
  listeners.add(notify);
  // Autre onglet : relire le stockage.
  const onStorage = () => {
    memory.clear();
    notify();
  };
  globalThis.addEventListener?.("storage", onStorage);
  return () => {
    listeners.delete(notify);
    globalThis.removeEventListener?.("storage", onStorage);
  };
}
