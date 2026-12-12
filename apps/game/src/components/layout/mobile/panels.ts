'use client';

import { useEffect, useRef } from 'react';

import { useForumStore } from '@/store/forumStore';
import { useWindowManagerStore } from '@/store/windowManagerStore';

/**
 * Sulla shell mobile c'è un solo pannello a schermo intero alla volta
 * (finestra del window manager, Bacheca o menu). Il window manager e il
 * forumStore non si conoscono: l'esclusione reciproca sta qui.
 *
 * Le finestre si *riducono*, non si chiudono: la scheda personaggio resta montata
 * (testi non salvati) e riaprirla dai Presenti la ripristina.
 */
export function hideAllWindows(): void {
  const { windows, minimizeWindow } = useWindowManagerStore.getState();
  windows.filter((w) => !w.isMinimized).forEach((w) => minimizeWindow(w.id));
}

/** Nasconde Bacheca e finestre aperte, poi esegue `open` (che apre il pannello voluto). */
export function openExclusive(open: () => void): void {
  hideAllWindows();
  const { isOpen, isCollapsed, collapseForum } = useForumStore.getState();
  if (isOpen && !isCollapsed) collapseForum();
  open();
}

/**
 * Mantiene l'esclusione anche quando un pannello si apre da un punto che non
 * passa da `openExclusive` (un link nella Bacheca, un evento): Bacheca che si apre
 * → finestre nascoste; finestra che compare con la Bacheca aperta → Bacheca ridotta.
 * `onPanelChange` scatta a ogni cambio di pannello (serve a chiudere il menu).
 */
export function usePanelExclusion(onPanelChange: () => void): void {
  const windows = useWindowManagerStore((s) => s.windows);
  const isForumActive = useForumStore((s) => s.isOpen && !s.isCollapsed);
  const collapseForum = useForumStore((s) => s.collapseForum);

  const prevForumActive = useRef(isForumActive);
  const prevVisibleIds = useRef<string[]>([]);
  const onChangeRef = useRef(onPanelChange);
  onChangeRef.current = onPanelChange;

  useEffect(() => {
    const visibleIds = windows.filter((w) => !w.isMinimized).map((w) => w.id);
    const forumJustOpened = isForumActive && !prevForumActive.current;
    const windowJustAppeared = visibleIds.some((id) => !prevVisibleIds.current.includes(id));

    if (forumJustOpened && visibleIds.length > 0) hideAllWindows();
    else if (isForumActive && windowJustAppeared) collapseForum();

    if (forumJustOpened || windowJustAppeared) onChangeRef.current();

    prevForumActive.current = isForumActive;
    prevVisibleIds.current = visibleIds;
  }, [windows, isForumActive, collapseForum]);
}
