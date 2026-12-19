import { createHash } from 'node:crypto';
import type { Llm } from '../../shared/ollama';
import { describeAppearance } from './appearance';
import type { Appearance } from './types';

/** Una categoria della scheda del bot, descritta a parole («sembra un agente di polizia»). `index` è la posizione dell'atteggiamento. */
export interface ImpressionCategory { index: number; text: string }

export interface ImpressionMatch { index: number; text: string; evidence: string }

export interface ImpressionResult {
  matches: ImpressionMatch[];
  /** true = il risultato era già calcolato: nessuna chiamata al modello. */
  cached: boolean;
  ms: number;
}

const SCHEMA = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: { category: { type: 'integer' }, evidence: { type: 'string' } },
        required: ['category', 'evidence'],
      },
    },
  },
  required: ['matches'],
};

/** Maiuscole, spazi e punteggiatura finale non contano nel confronto fra la citazione e il testo. */
const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.,;:!?«»"'*]+$/g, '').trim();
const MIN_EVIDENCE = 4;

/**
 * Quali categorie del bot descrivono questa persona, giudicate dal modello su ciò che si vede.
 *
 * Il modello può sbagliare in eccesso (un 9B inventava problemi 8 volte su 8 come critico), e qui un falso positivo
 * sposta fiducia e sospetto verso una persona innocente. Quindi: elenco numerato chiuso, nel dubbio niente, e ogni
 * categoria vale SOLO se il modello cita una frase che compare davvero nella descrizione (come `validateIntroducedName`).
 * Se il modello fallisce o la risposta non è valida: nessuna categoria, mai un errore al giocatore.
 */
export async function matchImpressions(llm: Llm, appearance: Appearance, categories: ImpressionCategory[]): Promise<ImpressionMatch[] | null> {
  const seen = describeAppearance(appearance).join('\n');
  if (!seen || categories.length === 0) return [];

  const system = [
    'Decidi quali categorie descrivono la persona che hai davanti, giudicando SOLO da ciò che è scritto nella descrizione.',
    'Produci SOLO un JSON: {"matches": [{"category": numero, "evidence": "frase copiata IDENTICA dalla descrizione"}]}.',
    '- Includi una categoria solo se la descrizione la dice o la fa capire chiaramente. Nel dubbio NON includerla.',
    '- "evidence" deve essere un pezzo di testo copiato parola per parola dalla descrizione: se non ne trovi uno, la categoria non vale.',
    '- Non dedurre da stereotipi, dal mestiere o da ciò che immagini: conta solo ciò che è scritto.',
    '- Una somiglianza o un paragone («come un…») non basta: serve che la descrizione dica che la persona È così. Se la stessa descrizione indica il contrario o aggiunge un «ma», non includere la categoria.',
    '- Se nessuna categoria si applica: {"matches": []}.',
    '',
    'Categorie:',
    ...categories.map((c) => `${c.index}. ${c.text}`),
  ].join('\n');

  try {
    const raw = (await llm.generateJson(
      [{ role: 'system', content: system }, { role: 'user', content: `Descrizione:\n${seen}` }],
      SCHEMA,
      { temperature: 0.1, numPredict: 220 },
    )) as { matches?: unknown };
    const haystack = normalize(seen);
    const byIndex = new Map(categories.map((c) => [c.index, c]));
    const out = new Map<number, ImpressionMatch>();
    for (const m of Array.isArray(raw.matches) ? raw.matches : []) {
      const { category, evidence } = (m ?? {}) as { category?: unknown; evidence?: unknown };
      if (typeof category !== 'number' || typeof evidence !== 'string') continue;
      const cat = byIndex.get(category);
      const needle = normalize(evidence);
      if (!cat || needle.length < MIN_EVIDENCE || !haystack.includes(needle)) continue;
      out.set(cat.index, { index: cat.index, text: cat.text, evidence: evidence.trim() });
    }
    return [...out.values()];
  } catch {
    return null;
  }
}

/**
 * L'aspetto di una persona non cambia durante la conversazione: il giudizio si calcola una volta per (aspetto, categorie)
 * e si riusa, quindi costa una chiamata al primo messaggio e zero dopo. I fallimenti non si ricordano (si riprova).
 */
export class ImpressionCache {
  private readonly entries = new Map<string, ImpressionMatch[]>();
  constructor(private readonly max = 200) {}

  async resolve(llm: Llm, appearance: Appearance, categories: ImpressionCategory[]): Promise<ImpressionResult | null> {
    const key = createHash('sha256').update(JSON.stringify([describeAppearance(appearance), categories])).digest('hex');
    const hit = this.entries.get(key);
    if (hit) return { matches: hit, cached: true, ms: 0 };
    const startedAt = Date.now();
    const matches = await matchImpressions(llm, appearance, categories);
    if (matches === null) return null;
    if (this.entries.size >= this.max) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, matches);
    return { matches, cached: false, ms: Date.now() - startedAt };
  }
}
