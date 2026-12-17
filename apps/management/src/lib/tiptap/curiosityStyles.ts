/**
 * Stili ammessi nella citazione di una curiosità: valori FISSI, non liberi.
 *
 * ⚠️ Devono coincidere con `CURIOSITY_COLORS`, `CURIOSITY_FONT_SIZES` e `CURIOSITY_ALIGNMENTS` in
 * `services/unified-backend/src/core/location/utils/curiosityHtml.ts`, che sanifica ciò che arriva:
 * un valore fuori elenco qui verrebbe tolto in silenzio dal backend. Niente npm workspace.
 */

export interface StyleOption {
  label: string;
  value: string;
}

/** I colori mostrano anche l'esadecimale: non ci si affida al solo colore per distinguerli. */
export const CURIOSITY_COLORS: readonly StyleOption[] = [
  { label: 'Nero', value: '#1a1a1a' },
  { label: 'Bordeaux', value: '#8b0000' },
  { label: 'Blu', value: '#1976d2' },
  { label: 'Verde', value: '#2e7d32' },
  { label: 'Oro', value: '#d4af37' },
  { label: 'Grigio', value: '#616161' }
];

/** La dimensione del testo senza stile: nel gioco e nell'editor. */
export const NORMAL_FONT_SIZE = '12px';

export const CURIOSITY_FONT_SIZES: readonly StyleOption[] = [
  { label: 'Piccolo', value: '10px' },
  { label: 'Normale', value: NORMAL_FONT_SIZE },
  { label: 'Medio', value: '14px' },
  { label: 'Grande', value: '16px' },
  { label: 'Molto grande', value: '22px' }
];

/** Stessi limiti del backend (`CURIOSITY_LIMITS`). */
export const CURIOSITY_QUOTE_MAX = 400;

/** Il browser restituisce i colori come `rgb(139, 0, 0)`: li riporta a esadecimale per confrontarli con la palette. */
export function normalizeColor(value: string | undefined | null): string {
  if (!value) return '';
  const m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(value.trim());
  if (!m) return value.trim().toLowerCase();
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}
