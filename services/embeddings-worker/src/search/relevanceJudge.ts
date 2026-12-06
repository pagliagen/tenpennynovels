/**
 * Giudice di pertinenza della ricerca: data una domanda e le sezioni trovate, dice quali
 * rispondono davvero. La ricerca per parola e quella per significato restituiscono anche
 * sezioni solo vicine per tema o per qualche parola ("Forzare il tiro" per "Come si lotta?"),
 * e il coseno non le separa (0.69 per una sezione inutile, 0.48 per una utile).
 *
 * Una sola chiamata con tutti i candidati: misurata su 14 domande del regolamento
 * (etichettate a mano), `google/gemini-3.5-flash-lite` scarta tutto il rumore e tiene 26 utili su 36;
 * una chiamata per risultato costa il 50% in più e tiene meno. Gemma 26B è instabile come giudice.
 */

export interface JudgeCandidate {
  id: string;
  title: string;
  heading: string;
  text: string;
}

export const JUDGE_MAX_CANDIDATES = 15;
export const JUDGE_MAX_QUERY_CHARS = 300;
/** Quanto di ogni sezione legge il giudice: l'inizio basta e tiene bassa la spesa (~1.500 token a ricerca). */
export const JUDGE_MAX_TEXT_CHARS = 700;

export const JUDGE_SYSTEM =
  'Sei un controllore di pertinenza per le regole di un gioco di ruolo. Ti viene data una domanda di un giocatore e dei paragrafi del regolamento numerati. ' +
  'Indica quali paragrafi contengono informazioni che servono davvero a rispondere alla domanda. ' +
  'Escludi i paragrafi che trattano solo un tema vicino, che condividono qualche parola o che sono generici. ' +
  'Se nessun paragrafo risponde, restituisci un elenco vuoto.';

export const JUDGE_SCHEMA = {
  type: 'object',
  properties: { pertinenti: { type: 'array', items: { type: 'integer' } } },
  required: ['pertinenti'],
  additionalProperties: false,
} as const;

export function buildJudgePrompt(query: string, candidates: JudgeCandidate[]): string {
  const lines = candidates.map((c, i) => {
    const where = c.heading ? `${c.title} › ${c.heading}` : c.title;
    return `[${i}] (${where}) ${c.text.replace(/\s+/g, ' ').trim().slice(0, JUDGE_MAX_TEXT_CHARS)}`;
  });
  return `Domanda: ${query.trim()}\n\nParagrafi:\n${lines.join('\n')}`;
}

/** Indici → id. Un indice fuori elenco o ripetuto si ignora; un formato sbagliato è `null` (= giudizio non valido). */
export function parseJudgement(json: unknown, candidates: JudgeCandidate[]): string[] | null {
  const list = (json as { pertinenti?: unknown } | null)?.pertinenti;
  if (!Array.isArray(list)) return null;
  const ids = new Set<string>();
  for (const index of list) {
    const candidate = Number.isInteger(index) ? candidates[index as number] : undefined;
    if (candidate) ids.add(candidate.id);
  }
  return [...ids];
}

/** Valida il corpo di `POST /search/judge`; `null` se non è nella forma attesa. */
export function parseJudgeRequest(body: unknown): { query: string; candidates: JudgeCandidate[] } | null {
  const { query, candidates } = (body ?? {}) as { query?: unknown; candidates?: unknown };
  if (typeof query !== 'string' || !query.trim() || query.length > JUDGE_MAX_QUERY_CHARS) return null;
  if (!Array.isArray(candidates) || candidates.length === 0 || candidates.length > JUDGE_MAX_CANDIDATES) return null;
  const parsed: JudgeCandidate[] = [];
  for (const c of candidates as Array<Record<string, unknown>>) {
    if (typeof c?.id !== 'string' || typeof c.text !== 'string') return null;
    parsed.push({
      id: c.id,
      title: typeof c.title === 'string' ? c.title.slice(0, 200) : '',
      heading: typeof c.heading === 'string' ? c.heading.slice(0, 200) : '',
      text: c.text.slice(0, JUDGE_MAX_TEXT_CHARS * 2),
    });
  }
  return { query, candidates: parsed };
}
