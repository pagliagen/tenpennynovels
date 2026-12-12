'use client';

import { useEffect, useState } from 'react';

/** Calo di altezza del visual viewport oltre il quale si considera aperta la tastiera */
const KEYBOARD_THRESHOLD_PX = 120;

const TABBAR_HEIGHT = 'calc(56px + env(safe-area-inset-bottom, 0px))';

/**
 * Altezza reale dell'area visibile e stato della tastiera virtuale, per la shell mobile.
 *
 * - `--app-height` (su `<html>`): altezza del visual viewport. Sui browser che non
 *   ridimensionano il layout all'apertura della tastiera (iOS Safari) `100dvh` non
 *   basta e il composer finirebbe sotto la tastiera.
 * - `--mobile-tabbar-h`: ingombro della tab bar; vale 0 con la tastiera aperta (la
 *   tab bar si nasconde per lasciare spazio alla chat). Lo usano anche finestre e
 *   Bacheca per non coprirla.
 *
 * `html[data-mobile-shell]` fa sì che il documento non scorra: `body` ha `min-height: 100vh`,
 * e su telefono `100vh` è più alto dell'area visibile (barra del browser), per cui la pagina
 * scorreva di decine di pixel portandosi dietro la tab bar.
 *
 * Variabili e attributo si tolgono allo smontaggio: a ≥1280px non devono esistere.
 */
export function useMobileViewport(): { keyboardOpen: boolean } {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    // Marca html: il CSS globale blocca lo scroll del documento solo con la shell montata
    root.dataset.mobileShell = 'true';
    let maxHeight = vv?.height ?? window.innerHeight;

    const update = () => {
      const height = vv?.height ?? window.innerHeight;
      // Il massimo si azzera quando lo schermo cambia (rotazione): l'altezza torna
      // plausibile solo se non c'è un campo a fuoco
      if (height > maxHeight || !isEditableFocused()) maxHeight = Math.max(height, maxHeight);
      const open = maxHeight - height > KEYBOARD_THRESHOLD_PX && isEditableFocused();

      root.style.setProperty('--app-height', `${Math.round(height)}px`);
      root.style.setProperty('--mobile-tabbar-h', open ? '0px' : TABBAR_HEIGHT);
      setKeyboardOpen(open);

      // iOS scorre il layout viewport quando compare la tastiera: si rimette a zero
      if (vv && vv.offsetTop > 0) window.scrollTo(0, 0);
    };

    const onOrientation = () => {
      maxHeight = 0;
      update();
    };

    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('orientationchange', onOrientation);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', onOrientation);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
      root.style.removeProperty('--app-height');
      root.style.removeProperty('--mobile-tabbar-h');
      delete root.dataset.mobileShell;
    };
  }, []);

  return { keyboardOpen };
}

function isEditableFocused(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}
