/**
 * Geometria della scheda personaggio.
 *
 * La misura a schermo la decide il ritratto grande, largo 340 px (avatar
 * 340×455): la finestra intera segue in proporzione e si riduce solo se il
 * viewport non basta. Le misure di stile restano quelle del mockup su un canvas
 * 1438×870, dove la scheda (linguette laterali comprese) occupa `SHEET_CROP`.
 */
export const SHEET_CANVAS = { width: 1438, height: 870 } as const;

/** Ingombro della scheda nel canvas del mockup (`.frame` nello SCSS ne è il disegno) */
export const SHEET_CROP = { x: 41, y: 40, width: 1356, height: 779 } as const;

/** Larghezza di `.portrait` nello SCSS */
const PORTRAIT_CANVAS_WIDTH = 454;
const PORTRAIT_WIDTH = 340;

/** Dimensione della finestra a scala 1: cornice più le linguette laterali che sporgono */
const width = Math.round((SHEET_CROP.width * PORTRAIT_WIDTH) / PORTRAIT_CANVAS_WIDTH);
export const SHEET_SIZE = { width, height: Math.round((width * SHEET_CROP.height) / SHEET_CROP.width) } as const;

const MAX_SCALE = 1;
/** Sotto questa scala il testo diventa illeggibile */
const MIN_SCALE = 0.83;
export const SHEET_MOBILE_BREAKPOINT = 760;

export function getSheetScale(viewportWidth: number, viewportHeight: number): number {
  const fit = Math.min((viewportWidth - 32) / SHEET_SIZE.width, (viewportHeight - 32) / SHEET_SIZE.height);
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, fit));
}

export function getSheetWindowSize(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  const scale = getSheetScale(viewportWidth, viewportHeight);
  return {
    width: Math.round(SHEET_SIZE.width * scale),
    height: Math.round(SHEET_SIZE.height * scale)
  };
}
