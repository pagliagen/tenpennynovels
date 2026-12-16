/**
 * Link esterni (es. la fonte di una curiosità): solo http/https.
 * Un `javascript:` o un `data:` in un href sarebbe XSS: il backend lo rifiuta già,
 * ma l'indirizzo si ricontrolla anche qui prima di renderizzarlo.
 */
export function toSafeHttpUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
