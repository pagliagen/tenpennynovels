import { API_CONFIG } from '@/constants/config';

/**
 * `Occupation.image` contiene un URL della CDN (upload dal gestionale), un percorso relativo al sito del gioco
 * (`/artifacts/occupations/x.webp`, quello del seed) o, in teoria, solo il nome del file. I percorsi e i nomi
 * si aprono sul sito del GIOCO: sul gestionale non esistono.
 */
const isAbsoluteUrl = (value: string): boolean => /^https?:\/\//i.test(value);

/** URL da mostrare per `image`, in qualunque forma sia salvata. Vuoto se manca. */
export function occupationImageSrc(image: string | null | undefined): string {
  const value = (image ?? '').trim();
  if (!value) return '';
  if (isAbsoluteUrl(value)) return value;
  const path = value.startsWith('/') ? value : `/artifacts/occupations/${value}`;
  return `${API_CONFIG.GAME_URL}${path}`;
}

/** Vero se `image` è un'immagine caricata (si può sostituire o rimuovere dalla CDN), falso se è un file statico del gioco. */
export function isUploadedOccupationImage(image: string | null | undefined): boolean {
  return isAbsoluteUrl((image ?? '').trim());
}
