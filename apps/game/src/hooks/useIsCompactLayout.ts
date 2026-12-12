'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Breakpoint del gioco. Ne esistono solo due oltre i 1280px:
 *
 * - `MOBILE_MAX_WIDTH` (1279): sotto la shell mobile/tablet (header, tab bar,
 *   pannelli a schermo intero, vedi components/layout/mobile). Speculare a
 *   `$mobile-max` in styles/tokens/_mobile.scss: tenerli allineati.
 * - `COMPACT_LAYOUT_BREAKPOINT` (1600): tra 1280 e 1599 la sidebar è un drawer
 *   e la Bacheca prende tutta la larghezza (ForumModal.module.scss ha la stessa
 *   soglia nella sua media query).
 */
export const MOBILE_MAX_WIDTH = 1279;
export const COMPACT_LAYOUT_BREAKPOINT = 1600;

function useMediaQuery(query: string): boolean {
  // matchMedia al posto di resize + innerWidth: un solo listener per query, e il
  // valore giusto già al primo render (niente flash del layout desktop sul telefono).
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  );
}

/** True a ≤1279px: shell mobile/tablet. */
export function useIsMobile(): boolean {
  return useMediaQuery(`(max-width: ${MOBILE_MAX_WIDTH}px)`);
}

/**
 * True sotto COMPACT_LAYOUT_BREAKPOINT: sidebar a drawer e Bacheca a tutta
 * larghezza. Include anche la fascia mobile (≤1279), dove però vince la shell.
 */
export function useIsCompactLayout(): boolean {
  return useMediaQuery(`(max-width: ${COMPACT_LAYOUT_BREAKPOINT - 1}px)`);
}
