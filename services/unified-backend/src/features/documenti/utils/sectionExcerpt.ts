/**
 * Quanto testo di una sezione si dà al modello (Bibliotecario). 1500 fino al 2026-12-12: era un limite
 * della CPU (Ollama sul VPS); con OpenRouter la sezione intera costa meno di un centesimo. Le sezioni più
 * lunghe del regolamento arrivano a ~7000 caratteri: oltre il tetto si manda la parte che ha corrisposto.
 * Tieni allineato `QA_MAX_CHUNK_CHARS` del worker (embeddings-worker/src/config/index.ts), che taglia da capo.
 */
export const SECTION_CONTEXT_CHARS = 4000;

/**
 * Estratto di una sezione: tutta se sta nel tetto, altrimenti una finestra attorno al punto in cui la ricerca
 * ha trovato la corrispondenza (`matchStart`/`matchEnd`, offset nel testo), allargata a capo riga. Senza
 * punto di corrispondenza si parte dall'inizio. Mai a metà parola; il taglio si segnala con «…».
 */
export function excerptAround(text: string, matchStart: number | undefined, matchEnd: number | undefined, maxChars: number): string {
  if (text.length <= maxChars) return text;

  const hasMatch = matchStart !== undefined && matchEnd !== undefined && matchStart >= 0 && matchEnd <= text.length && matchEnd >= matchStart;
  const center = hasMatch ? Math.floor((matchStart + matchEnd) / 2) : 0;
  let start = hasMatch ? Math.max(0, center - Math.floor(maxChars / 2)) : 0;
  let end = Math.min(text.length, start + maxChars);
  start = Math.max(0, end - maxChars);

  // Allarga ai confini: inizio dopo un a capo (o parola intera), fine prima di un a capo (o parola intera)
  if (start > 0) {
    const lineBreak = text.indexOf('\n', start);
    const space = text.indexOf(' ', start);
    const cut = lineBreak !== -1 && lineBreak - start < maxChars * 0.15 ? lineBreak + 1 : space !== -1 ? space + 1 : start;
    start = Math.min(cut, hasMatch ? Math.min(matchStart, text.length) : cut);
  }
  if (end < text.length) {
    const lineBreak = text.lastIndexOf('\n', end);
    const space = text.lastIndexOf(' ', end);
    const cut = lineBreak > end - maxChars * 0.15 ? lineBreak : space > start ? space : end;
    end = Math.max(cut, hasMatch ? Math.max(matchEnd, start) : cut);
    end = Math.min(end, start + maxChars + 1);
  }

  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}
