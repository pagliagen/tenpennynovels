import { API_CONFIG } from '@/constants/config';

/**
 * Immagine di una location come la mostra il gioco: `imageUrl` (upload sulla CDN) e, se manca, `image`
 * (file statico in `apps/game/public/artifacts/locations/`, quello che scrive il seeder).
 * Il file statico sta sul sito del gioco, non su quello del gestionale.
 */
export function staticLocationImageUrl(image: string | null | undefined): string {
  return image ? `${API_CONFIG.GAME_URL}/artifacts/locations/${encodeURIComponent(image)}` : '';
}

export function locationImageSrc(imageUrl: string | null | undefined, image: string | null | undefined): string {
  return imageUrl || staticLocationImageUrl(image);
}
