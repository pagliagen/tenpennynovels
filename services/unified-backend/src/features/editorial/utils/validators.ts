import { findAnachronisms } from './anachronisms';

/**
 * Controlli deterministici sulla bozza del modello (oggi la descrizione SEO). Il modello propone, il codice verifica: sono gli
 * stessi principi del bot (nomi propri solo se nelle fonti, niente anni sbagliati, niente testo di gioco).
 * Non bloccano la bozza: la persona vede cosa è fallito e decide.
 */

export interface DraftCheck {
  code: 'length' | 'year' | 'anachronism' | 'foreign-words' | 'unknown-name' | 'filler';
  ok: boolean;
  detail?: string;
}

/** Maiuscole che non sono nomi inventati: sfondo noto, titoli senza nome, espressioni fisse. */
const CAPITAL_ALLOWED = new Set([
  'londra', 'inghilterra', 'tamigi', 'impero', 'regina', 'dio', 'signore', 'signora', 'signorina', 'madame', 'natale', 'pasqua',
  'domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'altezza', 'maestà', 'eccellenza', 'inglese', 'italiano',
  'vittoria', 'vittoriana', 'vittoriano', 'britannico', 'britannica', 'parlamento',
]);

/** Parole straniere che un modello infila in un testo italiano («boulevard», «terminal»): minuscole, i nomi propri restano. */
const FOREIGN_WORDS = /\b(boulevard|terminal|station|street|market|downtown|skyline)\b/g;

export function foreignWords(text: string): string[] {
  return [...new Set([...text.matchAll(FOREIGN_WORDS)].map((m) => m[1]!))];
}

/**
 * Nomi propri a metà frase che non compaiono nel contesto: il modello li ha inventati («la locanda
 * Blue Boar», «il molo di Cutler»). Salta le parole a inizio frase o a inizio azione (la maiuscola è sintattica).
 */
export function unknownProperNames(draft: string, knownText: string): string[] {
  const known = knownText.toLowerCase();
  const out = new Set<string>();
  for (const m of draft.matchAll(/[A-ZÀ-Ý][a-zà-ÿ']{3,}/g)) {
    const before = draft.slice(0, m.index).trimEnd();
    if (before === '' || /[.!?*:"“«…—-]$/.test(before)) continue;
    const lower = m[0].toLowerCase();
    if (CAPITAL_ALLOWED.has(lower) || known.includes(lower)) continue;
    out.add(m[0]);
  }
  return [...out];
}

/** Frasi fatte che il modello ripete in ogni bozza: poche, ma riconoscibili. */
const FILLER = /\b(?:soffus\w{0,6}|fiocc\w{0,6}|aria (?:è )?dens\w{0,4}|dens[ao] (?:di|del|dell)|filtr\w{0,6} (?:tra|dalle|attraverso))\b/gi;

const stemOf = (w: string): string => w.toLowerCase().slice(0, 5);

/** Parole del pattern presenti nella bozza e non nel testo dell'autore (confronto per radice). */
function newWords(pattern: RegExp, draft: string, base: string): string[] {
  const have = new Set([...base.matchAll(pattern)].map((m) => stemOf(m[0])));
  return [...new Set([...draft.matchAll(pattern)].map((m) => m[0].toLowerCase()).filter((w) => !have.has(stemOf(w))))];
}

export const MAX_POSITIONS = 3;
export const MAX_POSITION_NAME_CHARS = 30;
export const MAX_POSITION_DESCRIPTION_CHARS = 160;

export interface SuggestedPosition {
  name: string;
  description: string;
}

/** Entrata e uscita non sono posti dove stare: sono il motivo per cui si generano posizioni vere. */
const PASSAGE_NAMES = /^(ingresso|uscita|entrata|porta|ingresso principale|uscita principale)$/i;

const norm = (text: string): string => text.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Pulisce ciò che il modello ha restituito (forma, doppioni, ingresso/uscita, posizioni già presenti, massimo 3)
 * e controlla il testo: lo scarto qui è silenzioso, i controlli sul testo informano la persona.
 */
export function cleanPositions(raw: unknown, existing: string[]): SuggestedPosition[] {
  if (!Array.isArray(raw)) return [];
  const taken = new Set(existing.map(norm));
  const out: SuggestedPosition[] = [];
  for (const item of raw) {
    const name = typeof (item as { name?: unknown })?.name === 'string' ? (item as { name: string }).name.trim().replace(/(?<![.:;])[.:;]+$/, '').replace(/^./, (c) => c.toUpperCase()) : '';
    const description = typeof (item as { description?: unknown })?.description === 'string' ? (item as { description: string }).description.trim() : '';
    if (!name || !description || name.length > MAX_POSITION_NAME_CHARS || PASSAGE_NAMES.test(name) || taken.has(norm(name))) continue;
    taken.add(norm(name));
    out.push({ name, description: description.slice(0, MAX_POSITION_DESCRIPTION_CHARS + 40) });
    if (out.length === MAX_POSITIONS) break;
  }
  return out;
}

/** Meta description: abbastanza lunga da dire qualcosa, abbastanza corta da non essere tagliata nei risultati di ricerca. */
export const SEO_MIN_CHARS = 120;
export const SEO_MAX_CHARS = 160;

export interface SeoDraftContext {
  title: string;
  /** Testo del documento da cui la descrizione deve venire: l'unica fonte di nomi, anni e fatti. */
  source: string;
}

/**
 * Controlli sulla descrizione SEO. Qui la bozza si SALVA da sola, quindi (a differenza delle bozze nel form) basta
 * un controllo fallito per scartarla. Nessun controllo sul testo di gioco: la pagina può parlare del gioco, e la
 * descrizione la descrive com'è.
 */
export function validateSeoDescription(text: string, ctx: SeoDraftContext): { ok: boolean; checks: DraftCheck[] } {
  const clean = text.trim();
  const known = `${ctx.title} ${ctx.source}`;
  const checks: DraftCheck[] = [];

  const lengthOk = clean.length >= SEO_MIN_CHARS && clean.length <= SEO_MAX_CHARS;
  checks.push({ code: 'length', ok: lengthOk, ...(lengthOk ? {} : { detail: `${clean.length} caratteri (da ${SEO_MIN_CHARS} a ${SEO_MAX_CHARS})` }) });

  // Un anno è lecito solo se il documento lo cita: la descrizione non porta fatti nuovi.
  const strangeYears = [...clean.matchAll(/(?<!\d)(1[0-9]\d{2}|20\d{2})(?!\d)/g)].map((m) => m[1]!).filter((y) => !ctx.source.includes(y) && !ctx.title.includes(y));
  checks.push({ code: 'year', ok: strangeYears.length === 0, ...(strangeYears.length ? { detail: `anno non presente nel documento: ${[...new Set(strangeYears)].join(', ')}` } : {}) });

  const anachronisms = [...new Set(findAnachronisms(clean).map((h) => h.word))].filter((w) => !ctx.source.toLowerCase().includes(w.toLowerCase()));
  checks.push({ code: 'anachronism', ok: anachronisms.length === 0, ...(anachronisms.length ? { detail: anachronisms.join(', ') } : {}) });

  const foreign = foreignWords(clean);
  checks.push({ code: 'foreign-words', ok: foreign.length === 0, ...(foreign.length ? { detail: foreign.join(', ') } : {}) });

  const unknown = unknownProperNames(clean, known);
  checks.push({ code: 'unknown-name', ok: unknown.length === 0, ...(unknown.length ? { detail: `nomi non presenti nel documento: ${unknown.join(', ')}` } : {}) });

  const filler = newWords(FILLER, clean, ctx.source);
  checks.push({ code: 'filler', ok: filler.length === 0, ...(filler.length ? { detail: `frasi fatte: ${filler.join(', ')}` } : {}) });

  return { ok: checks.every((c) => c.ok), checks };
}
