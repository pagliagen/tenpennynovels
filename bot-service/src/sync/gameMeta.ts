/**
 * Il testo che parla DEL gioco invece che del mondo. I documenti dell'ambientazione contengono anche frasi per chi
 * gioca («Nel gioco i pronomi…», tutta la «Presentazione»): il bot non deve ripeterle, o rompe il personaggio.
 * Copia deliberata della regola della sorgente: se quella cambia, questa va allineata (vedi il test).
 */
const GAME_META = /\b(giocator\w*|giocabil\w*|giocar\w*|gioco|PvE|PvP|PG|scheda|regolamento|campagna investigativa|leggi anche)\b|\bTen Penny Novels\b|\[[A-Z ]*LINK\]/i;
const GAME_META_CASE = /\bmaster\b/;
const SENTENCE_SPLIT = /(?<=[.!?])\s*(?=[A-ZÀ-Ý“"\[])|\n+/;
/** Frazione di frasi di gioco oltre la quale l'intero blocco è materiale per giocatori. */
export const META_DENSITY = 0.25;

export function mentionsGameMeta(text: string): boolean {
  return GAME_META.test(text) || GAME_META_CASE.test(text);
}

export function stripGameMeta(text: string): string {
  const sentences = text.split(SENTENCE_SPLIT).map((x) => x.trim()).filter(Boolean);
  const keep = sentences.filter((x) => !mentionsGameMeta(x));
  if (sentences.length > 0 && (sentences.length - keep.length) / sentences.length >= META_DENSITY) return '';
  return keep.join(' ');
}
