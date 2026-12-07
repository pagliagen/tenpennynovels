/**
 * Ordine e taglio della lista per le ricerche che non sono domande ("pedinare",
 * "occulto"). Qui non c'è un modello a giudicare: una parola non dice cosa si
 * cerca e la ricerca parte mentre si scrive.
 */

/** Da questo coseno una sezione vale quanto, o più, di una parola citata nel testo. */
export const STRONG_COSINE = 0.5;
/** Sotto `MIN_RESULTS` risultati si aggiungono sezioni affini da questo coseno in su. */
export const RELATED_COSINE = 0.45;
export const MIN_RESULTS = 3;

export interface TermMatch {
  keywordHit?: boolean;
  /** Tutte le parole cercate stanno nel titolo del documento o nell'intestazione */
  headingHit?: boolean;
  vectorScore?: number;
}

/**
 * Prima le parole in titolo o intestazione, poi le sezioni molto vicine per
 * significato, poi le parole trovate nel testo. Il resto (solo significato,
 * debole) sparisce, salvo che la lista resti quasi vuota. Un worker senza
 * `keywordHit` lascia la lista com'è.
 */
export function rankTermResults<T>(items: T[], matchOf: (item: T) => TermMatch | undefined): T[] {
  if (items.some(item => matchOf(item)?.keywordHit === undefined)) return items;

  const cosine = (item: T) => matchOf(item)?.vectorScore ?? 0;
  const byCosine = (a: T, b: T) => cosine(b) - cosine(a);

  const inHeading = items.filter(item => matchOf(item)?.headingHit === true);
  const others = items.filter(item => matchOf(item)?.headingHit !== true);
  const strong = others.filter(item => cosine(item) >= STRONG_COSINE).sort(byCosine);
  const weak = others.filter(item => cosine(item) < STRONG_COSINE);
  const inText = weak.filter(item => matchOf(item)?.keywordHit === true);

  const ranked = [...inHeading, ...strong, ...inText];
  const related = weak
    .filter(item => matchOf(item)?.keywordHit !== true && cosine(item) >= RELATED_COSINE)
    .sort(byCosine)
    .slice(0, Math.max(0, MIN_RESULTS - ranked.length));

  return [...ranked, ...related];
}
