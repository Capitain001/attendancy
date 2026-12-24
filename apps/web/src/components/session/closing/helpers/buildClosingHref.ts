// src/components/session/closing/helpers/buildClosingHref.ts

/** Adresse de l'écran de clôture d'une séance, sous le préfixe propre à chaque app. */
export function buildClosingHref(closingBasePath: string, scheduleId: string): string {
  return `${closingBasePath}/${encodeURIComponent(scheduleId)}`;
}
