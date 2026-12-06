/**
 * Giudice di pertinenza della ricerca (lato gioco). Per le domande, dopo aver trovato le sezioni,
 * una chiamata al modello (via embeddings-worker, `POST /search/judge`) dice quali rispondono davvero.
 * Il coseno e la corrispondenza per parola non bastano: «Forzare il tiro» esce per «Come si lotta?».
 *
 * Regola unica come per il resto dell'AI: il giudice c'è finché il modello è disponibile; altrimenti,
 * o se la chiamata fallisce, si ripiega su una soglia fissa (`passesFallback`) e la ricerca non si rompe.
 */
import { createHash } from 'node:crypto';

export interface JudgeInput {
  id: string;
  title: string;
  heading: string;
  text: string;
}

/** Senza modello: le corrispondenze per parola passano, quelle per significato solo con coseno ≥ 0.55. */
export const FALLBACK_MIN_COSINE = 0.55;
export const JUDGE_CACHE_TTL_SECONDS = 3600;
/** Una ricerca non aspetta il modello più di così: oltre, vale il ripiego. */
export const JUDGE_TIMEOUT_MS = 8_000;

export function passesFallback(match: { keywordHit?: boolean; vectorScore?: number } | undefined): boolean {
  // Un worker senza i campi nuovi non filtra (come per la soglia delle domande).
  if (!match || (match.keywordHit === undefined && match.vectorScore === undefined)) return true;
  return match.keywordHit === true || (match.vectorScore ?? 0) >= FALLBACK_MIN_COSINE;
}

/** Stessa domanda sugli stessi risultati = stesso giudizio: chi prova la ricerca la ripete di continuo. */
export function judgeCacheKey(query: string, ids: string[]): string {
  // Niente regex sulla punteggiatura finale: la domanda arriva dall'utente e `[?!.]+$` è lenta su «!!!!…».
  let end = query.trim().length;
  const trimmed = query.trim();
  while (end > 0 && '?!.'.includes(trimmed.charAt(end - 1))) end -= 1;
  const normalized = trimmed.slice(0, end).toLowerCase().split(/\s+/).join(' ');
  const sorted = [...ids].sort((a, b) => a.localeCompare(b));
  const digest = createHash('sha256').update(`${normalized}\n${sorted.join(',')}`).digest('hex');
  return `search:judge:v1:${digest}`;
}

export interface JudgeDeps {
  isAvailable(): Promise<boolean>;
  post(body: { query: string; candidates: JudgeInput[] }): Promise<{ relevant?: unknown }>;
  cacheGet(key: string): Promise<string | null>;
  cacheSet(key: string, value: string, ttlSeconds: number): Promise<void>;
  warn(message: string, meta?: unknown): void;
}

/**
 * Gli id che rispondono alla domanda, oppure `null` se non si può giudicare (modello spento, errore,
 * risposta strana): chi chiama usa allora `passesFallback`. Un elenco vuoto è un giudizio valido
 * («nessuna sezione risponde»).
 */
export async function judgeRelevance(query: string, inputs: JudgeInput[], deps: JudgeDeps): Promise<string[] | null> {
  if (inputs.length === 0) return [];
  const ids = inputs.map((i) => i.id);
  const key = judgeCacheKey(query, ids);

  const cached = await deps.cacheGet(key).catch(() => null);
  if (cached) {
    const parsed = parseIds(cached, ids);
    if (parsed) return parsed;
  }

  if (!(await deps.isAvailable())) return null;
  try {
    const { relevant } = await deps.post({ query, candidates: inputs });
    const kept = parseIds(JSON.stringify(relevant ?? null), ids);
    if (!kept) {
      deps.warn('[Search] giudizio di pertinenza non valido');
      return null;
    }
    await deps.cacheSet(key, JSON.stringify(kept), JUDGE_CACHE_TTL_SECONDS).catch(() => undefined);
    return kept;
  } catch {
    // Il client ha già registrato il motivo (timeout, credito, rete).
    return null;
  }
}

/** Un elenco di id, limitato a quelli chiesti; qualsiasi altra forma è `null`. */
function parseIds(raw: string, allowed: string[]): string[] | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) return null;
    const known = new Set(allowed);
    return (value as string[]).filter((id) => known.has(id));
  } catch {
    return null;
  }
}
