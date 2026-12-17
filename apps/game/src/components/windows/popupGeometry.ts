/**
 * Misura unica di tutti i popup (la scheda personaggio ha la sua, sheetGeometry.ts).
 *
 * La cornice è il disegno `images/windows/popup-frame.webp`: ha proporzioni
 * fisse, quindi la finestra si scala ma non si deforma. Le posizioni dentro il
 * disegno stanno in Window.module.scss, in percentuale di questa misura.
 */
export const POPUP_SIZE = { width: 960, height: 733 } as const;

/** Sotto questa scala il testo dentro l'area utile non ci sta più */
const MIN_SCALE = 0.8;

export function getPopupSize(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  const fit = Math.min((viewportWidth - 32) / POPUP_SIZE.width, (viewportHeight - 32) / POPUP_SIZE.height);
  const scale = Math.max(MIN_SCALE, Math.min(1, fit));
  return { width: Math.round(POPUP_SIZE.width * scale), height: Math.round(POPUP_SIZE.height * scale) };
}

/**
 * Popup Messaggi: disegno proprio (`images/messages/window.webp`, 2048×1450).
 * Stessa formula del CSS del prototipo: min(1150px, 86vw, 92dvh × 2048/1450).
 */
export const MESSAGES_ASPECT = 2048 / 1450;

export function getMessagesWindowSize(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  const width = Math.round(Math.min(1150, viewportWidth * 0.86, viewportHeight * 0.92 * MESSAGES_ASPECT));
  return { width, height: Math.round(width / MESSAGES_ASPECT) };
}

/**
 * Mappa rapida: il foglio è un disegno (`images/quick-map/book.webp`) di 880×658. A destra sporge la
 * Signal Board; sopra c'è la barra di trascinamento, che sta fuori dal foglio e non scala.
 */
export const QUICK_MAP_SHEET = { width: 880, height: 658 } as const;
export const QUICK_MAP_BOARD_OVERHANG = 140;
export const QUICK_MAP_DRAG_BAR = 28;

export function getQuickMapScale(viewportWidth: number, viewportHeight: number): number {
  return Math.min(
    1,
    (viewportWidth - 32) / (QUICK_MAP_SHEET.width + QUICK_MAP_BOARD_OVERHANG),
    (viewportHeight - 32 - QUICK_MAP_DRAG_BAR) / QUICK_MAP_SHEET.height
  );
}

export function getQuickMapWindowSize(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  const scale = getQuickMapScale(viewportWidth, viewportHeight);
  return {
    width: Math.round((QUICK_MAP_SHEET.width + QUICK_MAP_BOARD_OVERHANG) * scale),
    height: Math.round(QUICK_MAP_SHEET.height * scale) + QUICK_MAP_DRAG_BAR
  };
}
