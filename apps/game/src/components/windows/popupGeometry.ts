/**
 * Misura unica di tutti i popup (la scheda personaggio ha la sua, sheetGeometry.ts).
 *
 * La cornice è il disegno `images/windows/popup-frame.webp`: ha proporzioni
 * fisse, quindi la finestra si scala ma non si deforma. Le posizioni dentro il
 * disegno stanno in Window.module.scss, in percentuale di questa misura.
 */
export const POPUP_SIZE = { width: 792, height: 605 } as const;

/** Sotto questa scala il testo dentro l'area utile non ci sta più */
const MIN_SCALE = 0.8;
export const POPUP_MOBILE_BREAKPOINT = 768;

export function getPopupSize(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  const fit = Math.min((viewportWidth - 32) / POPUP_SIZE.width, (viewportHeight - 32) / POPUP_SIZE.height);
  const scale = Math.max(MIN_SCALE, Math.min(1, fit));
  return { width: Math.round(POPUP_SIZE.width * scale), height: Math.round(POPUP_SIZE.height * scale) };
}
