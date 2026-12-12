/**
 * Fusione fra ricerca per parola (Elasticsearch) e per significato (Qdrant).
 */

export type Ranking = 'hybrid' | 'keyword-first';

interface Ranked { chunkId: string; rank: number; vectorScore?: number; matchStart?: number; matchEnd?: number }

const RRF_K = 60;

/**
 * `hybrid`: Reciprocal Rank Fusion, i due motori pesano uguale (Bibliotecario,
 * bot, editoriale). `keyword-first`: tutte le corrispondenze per parola, nel loro
 * ordine, poi quelle trovate solo per significato.
 */
export function mergeResults<T extends Ranked>(keyword: T[], semantic: T[], limit: number, ranking: Ranking) {
  const merged = new Map<string, { data: T; score: number; vectorScore?: number; matchStart?: number; matchEnd?: number; keywordHit: boolean }>();

  for (const r of keyword) {
    merged.set(r.chunkId, { data: r, score: 1 / (RRF_K + r.rank), keywordHit: true });
  }
  for (const r of semantic) {
    const score = 1 / (RRF_K + r.rank);
    const existing = merged.get(r.chunkId);
    if (existing) {
      existing.score += score;
      existing.vectorScore = r.vectorScore;
      existing.matchStart = r.matchStart;
      existing.matchEnd = r.matchEnd;
    } else {
      merged.set(r.chunkId, { data: r, score, vectorScore: r.vectorScore, matchStart: r.matchStart, matchEnd: r.matchEnd, keywordHit: false });
    }
  }

  // La mappa è già in ordine di parola, poi di solo significato
  const items = [...merged.values()];
  if (ranking === 'hybrid') items.sort((a, b) => b.score - a.score);
  return items.slice(0, limit);
}
