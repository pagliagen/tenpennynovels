/**
 * Raggruppamento e navigazione delle corrispondenze di ricerca.
 *
 * Il backend restituisce sezioni, non documenti: la chiave di una
 * corrispondenza è documento + ancora.
 *
 * @module lib/search/hits
 */

interface HitLike {
  document: { _id: string };
  route: { anchor: string; fullPath: string };
}

export function hitKey(hit: HitLike): string {
  return `${hit.document._id}${hit.route.anchor}`;
}

/** Raggruppa per documento, nell'ordine di prima comparsa, senza doppioni. */
export function groupHits<T extends HitLike>(hits: T[]): T[][] {
  const groups = new Map<string, Map<string, T>>();
  for (const hit of hits) {
    const group = groups.get(hit.document._id) ?? new Map<string, T>();
    if (!group.has(hitKey(hit))) group.set(hitKey(hit), hit);
    groups.set(hit.document._id, group);
  }
  return [...groups.values()].map((group) => [...group.values()]);
}

/** Cursore da tastiera: -1 = nessuna selezione, poi scorre in cerchio. */
export function moveCursor(cursor: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1;
  if (cursor < 0) return delta === 1 ? 0 : length - 1;
  return (cursor + delta + length) % length;
}

/** Path senza query string né ancora. */
export function pathnameOf(url: string): string {
  return url.split(/[?#]/)[0] ?? '';
}
