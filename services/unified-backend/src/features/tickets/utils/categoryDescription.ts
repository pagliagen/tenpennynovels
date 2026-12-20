import { sanitizeRichText } from '@core/location/utils/locationRichText';
import { CATEGORY_DESCRIPTION_LIMITS } from './categoryRules';

/**
 * La descrizione è testo ricco come per location e oggetti: si sanifica SEMPRE qui e il testo semplice si ricava
 * dall'HTML. Un testo semplice inviato da solo azzera l'HTML (i due non devono divergere). Vuota è ammessa.
 */
export function withSanitizedDescription(body: unknown, cdnBaseUrl: string): { ok: true; body: unknown } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: true, body };
  const input = body as Record<string, unknown>;
  if (!('description' in input) && !('descriptionHtml' in input)) return { ok: true, body };
  const rich = sanitizeRichText({ text: input.description, html: input.descriptionHtml }, CATEGORY_DESCRIPTION_LIMITS, 'La descrizione', cdnBaseUrl);
  if (!rich.ok) return { ok: false, error: rich.error };
  return { ok: true, body: { ...input, description: rich.text, descriptionHtml: rich.html } };
}
