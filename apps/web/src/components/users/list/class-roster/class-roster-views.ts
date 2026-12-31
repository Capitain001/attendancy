export const CLASS_ROSTER_VIEW_LABELS = ["Étudiants", "Demandes", "Invitations en attente"];
export const CLASS_ROSTER_REQUESTS_VIEW_INDEX = 1;

// Raccourci vers les demandes, visible seulement depuis les autres vues.
export function resolveRequestsShortcutLabel(pendingCount: number, activeViewIndex: number) {
  if (pendingCount === 0 || activeViewIndex === CLASS_ROSTER_REQUESTS_VIEW_INDEX) return null;
  return `Demandes (${pendingCount})`;
}
