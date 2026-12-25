/**
 * Un modello piccolo copia sé stesso dal contesto (stesse immagini, stesse aperture). Il controllo è sui trigrammi di parole,
 * indipendente dalla lingua e senza elenchi: l'unico controllo sul testo che il nuovo cervello tiene.
 */
const SHINGLE = 3;
/** Una frase ripetuta di almeno questa lunghezza (in parole) è sempre un problema. */
const MIN_REPEATED_PHRASE_WORDS = 4;
/** Oppure bastano più di due trigrammi condivisi sparsi. */
const MAX_SHARED_SHINGLES = 2;

const words = (text: string): string[] => text.toLowerCase().replace(/['’]/g, ' ').match(/\p{L}+/gu) ?? [];

function shingles(ws: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + SHINGLE <= ws.length; i++) out.push(ws.slice(i, i + SHINGLE).join(' '));
  return out;
}

/** Tre parole brevi di fila («che non si») sono grammatica, non ripetizione. */
const isTrivial = (shingle: string): boolean => shingle.split(' ').every((w) => w.length <= 3);

/** Le frasi che la battuta riprende dalle ultime battute dello stesso bot, o la stessa apertura. Vuoto = nessuna ripetizione. */
export function repeatedFrom(draft: string, previousOwn: string[]): string[] {
  const ws = words(draft);
  const previous = new Set(previousOwn.flatMap((p) => shingles(words(p))));
  const hit = shingles(ws).map((s) => previous.has(s) && !isTrivial(s));
  const phrases: string[] = [];
  let shared = 0;
  for (let i = 0; i < hit.length;) {
    if (!hit[i]) { i++; continue; }
    let j = i;
    while (j + 1 < hit.length && hit[j + 1]) j++;
    shared += j - i + 1;
    phrases.push(ws.slice(i, j + SHINGLE).join(' '));
    i = j + 1;
  }
  const long = phrases.filter((p) => p.split(' ').length >= MIN_REPEATED_PHRASE_WORDS);
  const opener = ws.slice(0, SHINGLE).join(' ');
  const sameOpener = opener !== '' && previousOwn.some((p) => words(p).slice(0, SHINGLE).join(' ') === opener) ? [opener] : [];
  return long.length > 0 || shared > MAX_SHARED_SHINGLES ? [...(long.length > 0 ? long : phrases), ...sameOpener] : sameOpener;
}

export const repeatFeedback = (phrases: string[]): string => `Riprendi frasi o aperture già usate nei tuoi messaggi precedenti («${phrases.slice(0, 3).join('», «')}»): scrivi tutto con parole e gesti diversi.`;

/** C'è almeno una frase parlata fuori dai gesti tra asterischi? Una battuta fatta solo di gesti non risponde a chi ha parlato. */
export function hasSpeech(text: string): boolean {
  return (text.replace(/\*[^*]*\*?/g, ' ').match(/\p{L}/gu) ?? []).length >= 8;
}

export const SPEECH_FEEDBACK = "La battuta ha solo gesti, nessuna frase detta a voce. L'altro ti ha parlato: rispondigli a voce, dopo o fra i gesti.";
