import { API_CONFIG } from '@/constants/config';

/**
 * Immagine di un oggetto come la mostra il gioco: `imageUrl` (upload sulla CDN) e, se manca, `image`
 * (file statico in `apps/game/public/artifacts/items/`, quello del catalogo). Il file statico sta sul sito del gioco.
 */
export function staticItemImageUrl(image: string | null | undefined): string {
  return image ? `${API_CONFIG.GAME_URL}/artifacts/items/${encodeURIComponent(image)}` : '';
}

export function itemImageSrc(imageUrl: string | null | undefined, image: string | null | undefined): string {
  return imageUrl || staticItemImageUrl(image);
}
