/**
 * Geometria della scheda personaggio.
 *
 * Le misure di stile sono quelle del mockup su un canvas 1438×870; la finestra
 * è ritagliata sul contenuto e scalata in base al viewport.
 */
export const SHEET_CANVAS = { width: 1438, height: 870 } as const;

/** Porzione di canvas occupata dalla scheda */
export const SHEET_CROP = { x: 40, y: 38, width: 1360, height: 800 } as const;

const MAX_SCALE = 0.9;
/** Sotto questa scala il testo diventa illeggibile */
const MIN_SCALE = 0.62;
export const SHEET_MOBILE_BREAKPOINT = 760;

export function getSheetScale(viewportWidth: number, viewportHeight: number): number {
  const fit = Math.min((viewportWidth - 32) / SHEET_CROP.width, (viewportHeight - 32) / SHEET_CROP.height);
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, fit));
}

export function getSheetWindowSize(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  const scale = getSheetScale(viewportWidth, viewportHeight);
  return {
    width: Math.round(SHEET_CROP.width * scale),
    height: Math.round(SHEET_CROP.height * scale)
  };
}
