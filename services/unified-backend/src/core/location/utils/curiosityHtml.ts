import sanitizeHtml from 'sanitize-html';

/**
 * HTML della citazione di una curiosità («Cabinet of Curiosities»).
 *
 * Lo scrive solo chi ha `locations.update`, ma finisce nel gioco di tutti: si sanifica SEMPRE qui,
 * con una lista di permessi (mai fidarsi del client). Stessi stili a valori fissi della bacheca
 * (colori, dimensioni, allineamento): sono quelli che l'editor del gestionale
 * (`apps/management/src/lib/tiptap/curiosityStyles.ts`) può produrre, tenerli allineati.
 *
 * Le immagini sono ammesse **solo se caricate sulla nostra CDN, cartella `locations/`**: un URL
 * esterno esporrebbe l'IP di chi guarda la mappa. Il testo semplice (`quote`) si ricava da qui:
 * lo leggono il bot e i limiti di lunghezza.
 */

export const CURIOSITY_COLORS = ['#1a1a1a', '#8b0000', '#1976d2', '#2e7d32', '#d4af37', '#616161'] as const;
export const CURIOSITY_FONT_SIZES = ['10px', '12px', '14px', '16px', '22px'] as const;
export const CURIOSITY_ALIGNMENTS = ['left', 'center', 'right'] as const;

const exact = (values: readonly string[]): RegExp =>
  new RegExp(`^(${values.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`, 'i');

/** Prefisso che deve avere `src` di un'immagine: CDN + cartella `locations`. */
export function curiosityImagePrefix(cdnBaseUrl: string): string {
  return `${cdnBaseUrl.replace(/(?<!\/)\/+$/, '')}/locations/`;
}

/**
 * Il browser, rileggendo l'HTML, riscrive `#8b0000` come `rgb(139, 0, 0)`: senza questo passaggio il
 * colore verrebbe scartato (non è nella lista) e lo stile sparirebbe al salvataggio. Si riporta a esadecimale.
 */
export function rgbToHexInStyle(style: string): string {
  return style.replace(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0+)?\s*)?\)/gi, (m, r, g, b) => {
    const parts = [r, g, b].map((n) => Number(n));
    if (parts.some((n) => n > 255)) return m;
    return `#${parts.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  });
}

/** Larghezza di un'immagine: intero in px fra 20 e 1200 (l'altezza segue la proporzione). Altro = tolta. */
const IMAGE_WIDTH = { min: 20, max: 1200 } as const;

const withCleanWidth = (tagName: string, attribs: sanitizeHtml.Attributes): sanitizeHtml.Tag => {
  const { width, height: _height, ...rest } = attribs;
  const n = width && /^\d{1,4}$/.test(width.trim()) ? Number(width) : Number.NaN;
  return { tagName, attribs: n >= IMAGE_WIDTH.min && n <= IMAGE_WIDTH.max ? { ...rest, width: String(n) } : rest };
};

const withHexColors = (tagName: string, attribs: sanitizeHtml.Attributes): sanitizeHtml.Tag => ({
  tagName,
  attribs: attribs.style ? { ...attribs, style: rgbToHexInStyle(attribs.style) } : attribs
});

export function sanitizeCuriosityHtml(raw: string, cdnBaseUrl: string): string {
  const imagePrefix = curiosityImagePrefix(cdnBaseUrl);
  return sanitizeHtml(raw, {
    allowedTags: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'span', 'a', 'img'],
    allowedAttributes: {
      span: ['style'],
      p: ['style'],
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width']
    },
    allowedStyles: {
      span: { color: [exact(CURIOSITY_COLORS)], 'font-size': [exact(CURIOSITY_FONT_SIZES)] },
      p: { 'text-align': [exact(CURIOSITY_ALIGNMENTS)] }
    },
    allowedSchemes: ['https'],
    allowedSchemesByTag: { a: ['https'], img: ['https', 'http'] },
    transformTags: {
      img: withCleanWidth,
      span: withHexColors,
      p: withHexColors,
      a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' })
    },
    // Un'immagine fuori dalla nostra CDN sparisce per intero, non resta un <img> senza src.
    exclusiveFilter: (frame) => frame.tag === 'img' && !(frame.attribs.src ?? '').startsWith(imagePrefix),
    disallowedTagsMode: 'discard'
  }).trim();
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Testo visibile: niente tag né immagini, paragrafi e a capo diventano uno spazio. */
export function curiosityPlainText(html: string): string {
  const spaced = html.replace(/<\/p>|<br\s*\/?>/gi, ' ');
  const stripped = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} });
  return stripped
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}
