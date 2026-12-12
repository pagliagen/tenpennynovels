/**
 * Una sezione ha un punto Qdrant per pezzo: la ricerca vettoriale restituisce
 * pezzi, ma il resto del sistema ragiona per sezione (chunkId). Qui si
 * raggruppano: vince il pezzo con il coseno migliore, che dà il punteggio della
 * sezione e dice dove nel testo sta la corrispondenza.
 */
export interface PiecePoint {
  score: number;
  payload?: Record<string, unknown> | null;
}

export interface SectionHit {
  chunkId: string;
  documentId: string;
  slug: string;
  heading: string;
  type: string;
  parentSlug?: string;
  rank: number;
  /** Coseno grezzo del pezzo migliore della sezione. */
  vectorScore: number;
  /** Dove nel testo della sezione sta il pezzo migliore (undefined per i punti vecchi, uno per sezione). */
  matchStart?: number;
  matchEnd?: number;
}

const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** Quanti pezzi chiedere a Qdrant per ottenere `limit` sezioni: i pezzi della stessa sezione si contendono i posti. */
export function pieceFetchLimit(limit: number): number {
  return Math.max(limit * 4, 40);
}

export function groupPiecesBySection(points: PiecePoint[], limit: number): SectionHit[] {
  const best = new Map<string, PiecePoint>();
  for (const point of points) {
    const chunkId = point.payload?.chunkId;
    if (typeof chunkId !== 'string') continue;
    const current = best.get(chunkId);
    if (!current || point.score > current.score) best.set(chunkId, point);
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((point, index) => {
      const payload = point.payload ?? {};
      return {
        chunkId: payload.chunkId as string,
        documentId: typeof payload.documentId === 'string' ? payload.documentId : '',
        slug: typeof payload.slug === 'string' ? payload.slug : '',
        heading: typeof payload.heading === 'string' ? payload.heading : '',
        type: typeof payload.documentType === 'string' ? payload.documentType : '',
        parentSlug: typeof payload.parentSlug === 'string' ? payload.parentSlug : undefined,
        rank: index + 1,
        vectorScore: point.score,
        matchStart: num(payload.pieceStart),
        matchEnd: num(payload.pieceEnd)
      };
    });
}
