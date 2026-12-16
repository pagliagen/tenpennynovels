import { z } from 'zod';

/**
 * «Cabinet of curiosities» di una location: una citazione più un riferimento **scritto a mano**
 * come un'unica stringa, per esempio «Westminster | Parliament Square | Gli occhi della regina».
 * Nel gioco il riferimento è il link: porta alla `source` (URL esterno). Da 0 a `MAX_CURIOSITIES` per location.
 */
export const MAX_CURIOSITIES = 10;
export const CURIOSITY_LIMITS = { quote: 400, reference: 200, source: 500 } as const;

/**
 * Link esterno della curiosità (la fonte storica): solo http/https. Un `javascript:` o `data:`
 * in un href sarebbe XSS, quindi si rifiuta qui e si ricontrolla nel gioco prima di renderizzarlo.
 */
export function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

const text = (max: number) => z.string().trim().min(1).max(max);

export const curiositySchema = z.object({
  quote: text(CURIOSITY_LIMITS.quote),
  reference: text(CURIOSITY_LIMITS.reference),
  /** Dove porta il riferimento. Assente = il riferimento resta testo semplice, senza link. */
  source: z.string().trim().max(CURIOSITY_LIMITS.source).refine(isHttpUrl, 'URL non valido').optional(),
});

export const curiositiesSchema = z.array(curiositySchema).max(MAX_CURIOSITIES);

export type LocationCuriosityInput = z.infer<typeof curiositySchema>;

/** Convalida l'input del gestionale: `error` è un messaggio italiano pronto per la 400. */
export function sanitizeCuriosities(input: unknown):
  { ok: true; curiosities: LocationCuriosityInput[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: 'Le curiosità devono essere un elenco' };
  if (input.length > MAX_CURIOSITIES) return { ok: false, error: `Al massimo ${MAX_CURIOSITIES} curiosità per location` };
  // Si ricostruisce solo ciò che serve: un `_id` o un campo estraneo del client non entra.
  const picked = input.map((item) => {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const source = typeof o.source === 'string' ? o.source.trim() : o.source;
    return { quote: o.quote, reference: o.reference, ...(source ? { source } : {}) };
  });
  const parsed = curiositiesSchema.safeParse(picked);
  if (!parsed.success) {
    return { ok: false, error: 'Ogni curiosità richiede citazione e riferimento (testi non vuoti e non troppo lunghi); il link, se presente, deve essere un URL http o https' };
  }
  return { ok: true, curiosities: parsed.data };
}

export const NOTICE_MAX_CHARS = 300;

/** Nota di attenzione: stringa vuota = nessuna nota. */
export function sanitizeNotice(input: unknown): { ok: true; notice: string } | { ok: false; error: string } {
  if (input === null || input === undefined) return { ok: true, notice: '' };
  if (typeof input !== 'string') return { ok: false, error: 'La nota di attenzione deve essere un testo' };
  const notice = input.trim();
  if (notice.length > NOTICE_MAX_CHARS) return { ok: false, error: `La nota di attenzione supera ${NOTICE_MAX_CHARS} caratteri` };
  return { ok: true, notice };
}
