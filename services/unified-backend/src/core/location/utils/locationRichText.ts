import sanitizeHtml from 'sanitize-html';
import { sanitizeCuriosityHtml } from './curiosityHtml';

/**
 * Testo ricco di una location (descrizione principale e descrizione di ogni posizione): stesso editor e
 * stessa lista di permessi delle citazioni delle curiosità (`curiosityHtml.ts`).
 *
 * Due campi per ciascun testo: quello **semplice** (`description`) è la fonte per bot, controlli editoriali,
 * ricerca e limiti di lunghezza; `descriptionHtml` è lo stesso testo con stili e immagini, già sanificato, e
 * se manca vale il testo semplice. Con un HTML in ingresso il semplice si RICAVA da lì: quello inviato dal client non conta.
 */

export const DESCRIPTION_LIMITS = { text: 4000, html: 20000 } as const;
/** Descrizione di un oggetto del mercato o di un'occupazione (il modello ha max 2000 caratteri di testo). */
export const CATALOG_DESCRIPTION_LIMITS = { text: 2000, html: 10000 } as const;
export const POSITION_DESCRIPTION_LIMITS = { text: 500, html: 3000 } as const;

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Testo visibile con i paragrafi e gli a capo conservati come `\n` (a differenza delle citazioni, che sono una riga sola). */
export function richPlainText(html: string): string {
  const withBreaks = html.replace(/<\/p>|<br\s*\/?>/gi, '\n');
  // Mai una regex sui tag (`<<script>script>` ne lascerebbe uno): si usa lo stesso parser delle citazioni.
  const stripped = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return stripped
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type RichTextResult = { ok: true; text: string; html: string } | { ok: false; error: string };

/**
 * `html` assente o vuoto → vale `text` (e `html` resta vuoto). Con `html` si sanifica SEMPRE e il testo si ricava da lì.
 * Un'immagine sola, senza testo, dà testo vuoto: spetta a chi chiama decidere se è ammesso.
 */
export function sanitizeRichText(
  input: { text?: unknown; html?: unknown },
  limits: { text: number; html: number },
  label: string,
  cdnBaseUrl: string
): RichTextResult {
  const rawHtml = typeof input.html === 'string' ? input.html.trim() : '';
  if (rawHtml !== '') {
    if (rawHtml.length > limits.html * 2) return { ok: false, error: `${label}: testo formattato troppo lungo` };
    const html = sanitizeCuriosityHtml(rawHtml, cdnBaseUrl);
    const text = richPlainText(html);
    if (text.length > limits.text) return { ok: false, error: `${label} supera ${limits.text} caratteri di testo` };
    if (html.length > limits.html) return { ok: false, error: `${label}: la formattazione è troppo pesante, semplificala` };
    return { ok: true, text, html };
  }
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (text.length > limits.text) return { ok: false, error: `${label} supera ${limits.text} caratteri` };
  return { ok: true, text, html: '' };
}

export interface PositionInput {
  name: string;
  image?: string;
  description?: string;
  descriptionHtml?: string;
  _id?: string;
}

export type PositionsResult = { ok: true; positions: PositionInput[] } | { ok: false; error: string };

/** Ricostruisce solo i campi noti di ogni posizione (un campo estraneo del client non entra) e sanifica le descrizioni. */
export function sanitizePositions(input: unknown, cdnBaseUrl: string): PositionsResult {
  if (!Array.isArray(input)) return { ok: false, error: 'Le posizioni devono essere un elenco' };
  const out: PositionInput[] = [];
  for (const item of input) {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name || name.length > 50) return { ok: false, error: 'Ogni posizione richiede un nome (max 50 caratteri)' };
    const rich = sanitizeRichText({ text: o.description, html: o.descriptionHtml }, POSITION_DESCRIPTION_LIMITS, `La descrizione della posizione «${name}»`, cdnBaseUrl);
    if (!rich.ok) return rich;
    const image = typeof o.image === 'string' ? o.image.trim() : '';
    out.push({
      name,
      ...(image ? { image: image.slice(0, 500) } : {}),
      description: rich.text,
      ...(rich.html ? { descriptionHtml: rich.html } : {}),
      ...(typeof o._id === 'string' && /^[a-f\d]{24}$/i.test(o._id) ? { _id: o._id } : {})
    });
  }
  return { ok: true, positions: out };
}

export type CatalogDescription =
  | { ok: true; value: { description: string; descriptionHtml: string } | null }
  | { ok: false; error: string; code: 'INVALID_DESCRIPTION' | 'DESCRIPTION_REQUIRED' };

/**
 * Descrizione di un oggetto o di un'occupazione: sanifica e ricava il testo semplice dall'HTML.
 * In modifica (`required: false`) senza né testo né HTML il campo non si tocca (`value: null`);
 * se c'è qualcosa, il testo non può restare vuoto.
 */
export function resolveCatalogDescription(
  text: unknown,
  html: unknown,
  cdnBaseUrl: string,
  required: boolean
): CatalogDescription {
  if (!required && typeof text !== 'string' && typeof html !== 'string') return { ok: true, value: null };
  const rich = sanitizeRichText({ text, html }, CATALOG_DESCRIPTION_LIMITS, 'La descrizione', cdnBaseUrl);
  if (!rich.ok) return { ok: false, error: rich.error, code: 'INVALID_DESCRIPTION' };
  if (rich.text.length === 0) return { ok: false, error: 'La descrizione è richiesta', code: 'DESCRIPTION_REQUIRED' };
  return { ok: true, value: { description: rich.text, descriptionHtml: rich.html } };
}
