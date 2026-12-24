import { FIELD_KEYS, type Dossier, type FieldKey } from './dossier';

/** Registro chiuso: ogni rilievo ha una categoria, così lo staff li legge e li filtra allo stesso modo. */
export const CATEGORIES = {
  anacronismo: 'Anacronismo',
  incoerenza: 'Incoerenza interna',
  occupazione: 'Occupazione e storia',
  estrazione: 'Istruzione e ceto',
  verosimiglianza: 'Verosimiglianza',
  luoghi: 'Luoghi e ambientazione',
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];
export const SEVERITIES = ['alta', 'media', 'bassa'] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface Finding {
  category: Category;
  severity: Severity;
  field: FieldKey;
  /** Parole esatte del dossier: verificate dal codice. */
  quote: string;
  observation: string;
  /** Cosa chiedere o controllare: il verdetto resta allo staff. */
  question: string;
}

export interface ParsedReview {
  findings: Finding[];
  /** Rilievi scartati (citazione non trovata, campo o categoria fuori elenco, testo mancante). */
  dropped: number;
}

const norm = (s: string): string => s.toLowerCase().replace(/[“”«»"']/g, '"').replace(/\s+/g, ' ').trim();
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const MIN_QUOTE_CHARS = 8;
export const MAX_FINDINGS = 12;

/** La citazione deve comparire nel campo indicato: il modello non può inventarla. */
export function quoteIsGenuine(quote: string, fieldText: string | undefined): boolean {
  const q = norm(quote);
  return q.length >= MIN_QUOTE_CHARS && !!fieldText && norm(fieldText).includes(q);
}

/** Valida l'output del modello; `null` se non ha la forma attesa (= analisi non valida, non «nessun rilievo»). */
export function parseReview(json: unknown, dossier: Dossier): ParsedReview | null {
  const raw = (json as { findings?: unknown } | null)?.findings;
  if (!Array.isArray(raw)) return null;
  const findings: Finding[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const item of raw as Array<Record<string, unknown>>) {
    const category = item?.category as Category;
    const severity = item?.severity as Severity;
    const field = item?.field as FieldKey;
    const quote = text(item?.quote, 400);
    const observation = text(item?.observation, 600);
    const question = text(item?.question, 300);
    const valid = CATEGORY_KEYS.includes(category) && (SEVERITIES as readonly string[]).includes(severity) && FIELD_KEYS.includes(field)
      && observation !== '' && question !== '' && quoteIsGenuine(quote, dossier.fields[field]);
    const key = `${field}|${norm(quote)}|${category}`;
    if (!valid || seen.has(key) || findings.length >= MAX_FINDINGS) { dropped++; continue; }
    seen.add(key);
    findings.push({ category, severity, field, quote, observation, question });
  }
  const order = { alta: 0, media: 1, bassa: 2 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return { findings, dropped };
}
