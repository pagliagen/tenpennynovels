import { z } from 'zod';

/**
 * «Cabinet of curiosities» di una location: una citazione più un riferimento in tre parti
 * (distretto | luogo | titolo), per esempio «Westminster | Parliament Square | Gli occhi della regina».
 * Una location ne ha da 0 a `MAX_CURIOSITIES`.
 */
export const MAX_CURIOSITIES = 10;
export const CURIOSITY_LIMITS = { quote: 400, reference: 100 } as const;

const text = (max: number) => z.string().trim().min(1).max(max);

export const curiositySchema = z.object({
  quote: text(CURIOSITY_LIMITS.quote),
  district: text(CURIOSITY_LIMITS.reference),
  place: text(CURIOSITY_LIMITS.reference),
  title: text(CURIOSITY_LIMITS.reference),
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
    return { quote: o.quote, district: o.district, place: o.place, title: o.title };
  });
  const parsed = curiositiesSchema.safeParse(picked);
  if (!parsed.success) {
    return { ok: false, error: 'Ogni curiosità richiede citazione, distretto, luogo e titolo (testi non vuoti e non troppo lunghi)' };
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
