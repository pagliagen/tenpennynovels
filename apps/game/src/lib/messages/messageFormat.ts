/**
 * Formattazione dei messaggi: `[b]`, `[i]`, `[u]` e link http/https.
 *
 * Funzione pura (niente React) per poterla provare con `node:test`.
 * Il testo non diventa mai HTML: chi renderizza costruisce elementi React, quindi
 * non c'è nulla da sanificare. L'unico rischio è l'href dei link, che passa da
 * `toSafeHttpUrl` (solo http/https).
 */

import { toSafeHttpUrl } from '@/lib/utils/safeUrl';

export type FormatTag = 'b' | 'i' | 'u';

export type MessageNode =
  | { type: 'text'; value: string }
  | { type: 'link'; url: string; label: string }
  | { type: FormatTag; children: MessageNode[] };

const TAG_RE = /\[(b|i|u)\]([\s\S]*?)\[\/\1\]/i;
const URL_RE = /(https?:\/\/[^\s<>]+)/gi;
const MAX_DEPTH = 8;

function linkify(text: string): MessageNode[] {
  return text
    .split(URL_RE)
    .filter((part) => part !== '')
    .map((part): MessageNode => {
      const url = /^https?:\/\//i.test(part) ? toSafeHttpUrl(part) : null;
      return url ? { type: 'link', url, label: part } : { type: 'text', value: part };
    });
}

export function parseMessage(text: string, depth = 0): MessageNode[] {
  if (depth > MAX_DEPTH) return linkify(text);
  const nodes: MessageNode[] = [];
  let rest = text;
  for (let match = TAG_RE.exec(rest); match; match = TAG_RE.exec(rest)) {
    const tag = (match[1] ?? 'b').toLowerCase() as FormatTag;
    nodes.push(...linkify(rest.slice(0, match.index)));
    nodes.push({ type: tag, children: parseMessage(match[2] ?? '', depth + 1) });
    rest = rest.slice(match.index + match[0].length);
  }
  nodes.push(...linkify(rest));
  return nodes;
}

/** Testo senza marcatori, per anteprime della lista e download */
export function stripFormatting(text: string): string {
  return text.replace(/\[\/?(b|i|u)\]/gi, '');
}

/** Frammenti di `text` con la parte che corrisponde a `query` marcata (ricerca senza maiuscole) */
export function splitByQuery(text: string, query: string): Array<{ text: string; match: boolean }> {
  const q = query.trim().toLocaleLowerCase('it');
  if (!q) return [{ text, match: false }];
  const lower = text.toLocaleLowerCase('it');
  // toLocaleLowerCase può cambiare la lunghezza (es. İ): in quel caso non si evidenzia
  if (lower.length !== text.length) return [{ text, match: false }];
  const out: Array<{ text: string; match: boolean }> = [];
  let from = 0;
  for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, from)) {
    if (i > from) out.push({ text: text.slice(from, i), match: false });
    out.push({ text: text.slice(i, i + q.length), match: true });
    from = i + q.length;
  }
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out;
}

export function includesQuery(text: string, query: string): boolean {
  const q = query.trim().toLocaleLowerCase('it');
  return !q || stripFormatting(text).toLocaleLowerCase('it').includes(q);
}
