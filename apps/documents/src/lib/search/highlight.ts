/**
 * Evidenziazione delle parole cercate.
 *
 * Lavora sul testo, mai sull'HTML: nel documento si avvolgono i nodi di testo
 * già sanificati, quindi la query non può introdurre markup.
 *
 * @module lib/search/highlight
 */

const STOP_WORDS = new Set(
  ('che chi come cosa dove quando perche quale quali quanto quanta quanti quante posso possiamo ' +
    'sono con per del dello della delle dei degli nel nella nelle sul sulla gli una uno alla alle ' +
    'nei dal dalla tra fra non puo piu mio mia mi dimmi spiegami parlami').split(' ')
);

const MIN_TERM_LENGTH = 3;
const MARK_ATTRIBUTE = 'data-search-mark';

/**
 * Minuscole senza accenti, un carattere per carattere: gli indici sul testo
 * ripiegato valgono anche sull'originale.
 */
function fold(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    const base = char.normalize('NFD').charAt(0).toLowerCase();
    out += base.length === 1 ? base : char;
  }
  return out;
}

export function searchTerms(query: string): string[] {
  const words = fold(query).split(/[^\p{L}\p{N}]+/u);
  return [...new Set(words.filter((w) => w.length >= MIN_TERM_LENGTH && !STOP_WORDS.has(w)))];
}

export interface TextSegment {
  text: string;
  match: boolean;
}

export function splitByTerms(text: string, terms: string[]): TextSegment[] {
  const folded = fold(text);
  const ranges: Array<[number, number]> = [];

  for (const term of terms) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) {
      ranges.push([at, at + term.length]);
    }
  }

  ranges.sort((a, b) => a[0] - b[0]);

  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (end <= cursor) continue;
    const from = Math.max(start, cursor);
    if (from > cursor) segments.push({ text: text.slice(cursor, from), match: false });
    segments.push({ text: text.slice(from, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });

  return segments;
}

/** Avvolge in <mark> le occorrenze sotto `root`. Restituisce la funzione che le toglie. */
export function highlightElement(root: HTMLElement, terms: string[]): () => void {
  if (terms.length === 0) return () => {};

  const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  for (const node of textNodes) {
    const segments = splitByTerms(node.data, terms);
    if (!segments.some((s) => s.match)) continue;

    const fragment = root.ownerDocument.createDocumentFragment();
    for (const segment of segments) {
      if (!segment.match) {
        fragment.append(segment.text);
        continue;
      }
      const mark = root.ownerDocument.createElement('mark');
      mark.setAttribute(MARK_ATTRIBUTE, '');
      mark.textContent = segment.text;
      fragment.append(mark);
    }
    node.replaceWith(fragment);
  }

  return () => {
    root.querySelectorAll(`mark[${MARK_ATTRIBUTE}]`).forEach((mark) => {
      const parent = mark.parentNode;
      mark.replaceWith(mark.textContent ?? '');
      parent?.normalize();
    });
  };
}
