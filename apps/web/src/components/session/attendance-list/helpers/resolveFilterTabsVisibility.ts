// src/components/session/attendance-list/helpers/resolveFilterTabsVisibility.ts
const SCROLL_THRESHOLD = 8;
const TABS_HEIGHT = 48;

/**
 * Onglets repliés au scroll vers le bas, réaffichés au scroll vers le haut.
 * Deux garde-fous contre le clignotement, le repli agrandissant la zone scrollable :
 * liste trop courte, et recalage automatique du scroll en bas de liste.
 */
export function resolveFilterTabsVisibility({
  isVisible,
  previousScrollTop,
  scrollTop,
  maxScrollTop,
}: {
  isVisible: boolean;
  previousScrollTop: number;
  scrollTop: number;
  maxScrollTop: number;
}): boolean {
  const delta = scrollTop - previousScrollTop;

  if (scrollTop <= 4) return true;
  if (delta > SCROLL_THRESHOLD) return isVisible && maxScrollTop <= TABS_HEIGHT;
  if (delta < -SCROLL_THRESHOLD && scrollTop < maxScrollTop - 1) return true;
  return isVisible;
}
