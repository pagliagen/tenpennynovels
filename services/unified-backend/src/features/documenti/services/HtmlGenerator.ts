/**
 * HtmlGenerator Service
 *
 * Converts TipTap Delta JSON to HTML with automatic H1 ID injection.
 * Similar to ChunkParser but outputs HTML instead of plaintext.
 *
 * Usage:
 *   const html = generateHtml(contentDelta, { injectHeadingIds: true });
 *   // Returns: "<h1 id=\"slug\">Title</h1><p>Content...</p>"
 */

import slugify from 'slugify';

export interface HtmlGeneratorOptions {
  injectHeadingIds?: boolean;  // Default: true - inject id="slug" into all heading tags
}

interface TipTapNode {
  type: string;
  attrs?: Record<string, any>;
  content?: TipTapNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, any> }>;
}

interface TipTapDelta {
  type: 'doc';
  content?: TipTapNode[];
}

/**
 * Main generator function - converts TipTap Delta JSON to HTML
 */
export function generateHtml(
  contentDelta: any,
  options: HtmlGeneratorOptions = {}
): string {
  const { injectHeadingIds = true } = options;

  // Ensure contentDelta is an object
  const delta = typeof contentDelta === 'string'
    ? JSON.parse(contentDelta)
    : contentDelta;

  if (!delta || delta.type !== 'doc') {
    throw new Error('Invalid TipTap Delta: must be a doc node');
  }

  const nodes = delta.content || [];
  let html = '';

  for (const node of nodes) {
    html += nodeToHtml(node, injectHeadingIds);
  }

  return html.trim();
}

/**
 * Convert a single TipTap node to HTML (recursive)
 */
function nodeToHtml(node: TipTapNode, injectHeadingIds: boolean): string {
  switch (node.type) {
    // ========== HEADINGS ==========
    case 'heading': {
      const level = node.attrs?.level || 1;
      const tag = `h${level}`;
      const text = extractTextContent(node);

      const align = alignClassAttr(node);

      // Use existing ID if present
      if (node.attrs?.id) {
        return `<${tag} id="${node.attrs.id}"${align}>${text}</${tag}>`;
      }

      // Inject slug-based ID on all heading levels for anchor navigation
      if (injectHeadingIds) {
        const slug = generateSlug(text);
        return `<${tag} id="${slug}"${align}>${text}</${tag}>`;
      }

      return `<${tag}${align}>${text}</${tag}>`;
    }

    // ========== PARAGRAPHS ==========
    case 'paragraph': {
      const content = node.content
        ? node.content.map(child => inlineNodeToHtml(child)).join('')
        : '';
      return content ? `<p${alignClassAttr(node)}>${content}</p>` : '';
    }

    // ========== LISTS ==========
    case 'bulletList': {
      const items = (node.content || [])
        .map(item => nodeToHtml(item, injectHeadingIds))
        .join('');
      return `<ul>${items}</ul>`;
    }

    case 'orderedList': {
      const items = (node.content || [])
        .map(item => nodeToHtml(item, injectHeadingIds))
        .join('');
      const start = node.attrs?.start;
      return start && start !== 1
        ? `<ol start="${start}">${items}</ol>`
        : `<ol>${items}</ol>`;
    }

    case 'listItem': {
      const content = (node.content || [])
        .map(child => nodeToHtml(child, injectHeadingIds))
        .join('');
      return `<li>${content}</li>`;
    }

    // ========== BLOCKQUOTE ==========
    case 'blockquote': {
      const content = (node.content || [])
        .map(child => nodeToHtml(child, injectHeadingIds))
        .join('');
      return `<blockquote>${content}</blockquote>`;
    }

    // ========== CODE BLOCK ==========
    case 'codeBlock': {
      const text = extractTextContent(node);
      const language = node.attrs?.language;
      return language
        ? `<pre><code class="language-${language}">${escapeHtml(text)}</code></pre>`
        : `<pre><code>${escapeHtml(text)}</code></pre>`;
    }

    // ========== HORIZONTAL RULE ==========
    case 'horizontalRule': {
      return '<hr>';
    }

    // ========== HARD BREAK ==========
    case 'hardBreak': {
      return '<br>';
    }

    // ========== BLOCCO DI LAYOUT ==========
    case 'layoutBlock': {
      const content = (node.content || [])
        .map(child => nodeToHtml(child, injectHeadingIds))
        .join('');
      const cls = LAYOUT_BLOCK_CLASSES[String(node.attrs?.variant ?? '')];
      // Variante sconosciuta: si perde il layout, non il contenuto.
      return cls ? `<div class="${cls}">${content}</div>` : content;
    }

    case 'layoutColumn': {
      const content = (node.content || [])
        .map(child => nodeToHtml(child, injectHeadingIds))
        .join('');
      return `<div class="${LAYOUT_COLUMN_CLASS}">${content}</div>`;
    }

    // ========== IMAGE ==========
    case 'image': {
      return imageToHtml(node);
    }

    // ========== TABLE (basic support) ==========
    case 'table': {
      const rows = (node.content || [])
        .map(row => nodeToHtml(row, injectHeadingIds))
        .join('');
      return `<table>${rows}</table>`;
    }

    case 'tableRow': {
      const cells = (node.content || [])
        .map(cell => nodeToHtml(cell, injectHeadingIds))
        .join('');
      return `<tr>${cells}</tr>`;
    }

    case 'tableCell': {
      const content = (node.content || [])
        .map(child => nodeToHtml(child, injectHeadingIds))
        .join('');
      return `<td>${content}</td>`;
    }

    case 'tableHeader': {
      const content = (node.content || [])
        .map(child => nodeToHtml(child, injectHeadingIds))
        .join('');
      return `<th>${content}</th>`;
    }

    // ========== TEXT (should not appear at top level, but handle gracefully) ==========
    case 'text': {
      return escapeHtml(node.text || '');
    }

    // ========== UNKNOWN NODE TYPE ==========
    default: {
      // Fallback: try to render children or text
      if (node.content) {
        return (node.content as TipTapNode[])
          .map(child => nodeToHtml(child, injectHeadingIds))
          .join('');
      }
      if (node.text) {
        return escapeHtml(node.text);
      }
      return '';
    }
  }
}

/**
 * Scala della dimensione del carattere: valore scritto da TipTap (estensione
 * FontSize, `apps/management/src/lib/tiptap/fontSizes.ts`) → classe CSS.
 * Le classi sono definite in `apps/documents/.../DocumentDetail.module.scss`.
 * Tre posti da tenere allineati (niente npm workspace per condividerli).
 */
// Allineamento di paragrafi e titoli (estensione TextAlign del gestionale).
// Esce come classe, come la dimensione del carattere: insieme chiuso, e il
// sanitizer di apps/documents ammette `style` solo per i colori. Sinistra è il
// default e non ha classe. Le classi `ta-*` sono in DocumentDetail.module.scss.
export const ALIGN_CLASSES: Record<string, string> = {
  center: 'ta-center',
  right: 'ta-right',
  justify: 'ta-justify'
};

/**
 * Blocchi di layout (`div` con classe): variante dell'editor → classe del sito.
 * Registro CHIUSO: niente classi o `style` liberi. ⚠️ Da tenere allineato in
 * tre posti (niente npm workspace): `apps/management/src/lib/tiptap/layoutBlock.ts`,
 * `LAYOUT_CLASSES` in `apps/documents/src/lib/sanitizeDocumentHtml.ts` e le
 * classi `blk-*` in `DocumentDetail.module.scss` (test di allineamento in management).
 */
export const LAYOUT_BLOCK_CLASSES: Record<string, string> = {
  row: 'blk-row',
  'cols-2': 'blk-cols-2',
  'cols-3': 'blk-cols-3',
  callout: 'blk-callout',
  quote: 'blk-quote'
};

export const LAYOUT_COLUMN_CLASS = 'blk-col';

function alignClassAttr(node: TipTapNode): string {
  const cls = ALIGN_CLASSES[String(node.attrs?.textAlign ?? '')];
  return cls ? ` class="${cls}"` : '';
}

// Solo esadecimale o rgb()/rgba(): il valore finisce dentro `style`, e
// `escapeHtml` non impedisce di aggiungere altre dichiarazioni
// (`red; background: url(...)`). Stesso criterio del sanitizer di
// apps/documents (src/lib/sanitizeDocumentHtml.ts), che ammette `style` solo
// per `color` e `background-color`: se cambia uno va allineato l'altro.
const BYTE = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|\\d?\\d)';
const ALPHA = '(?:0|1|0?\\.\\d+|1\\.0+)';
const CSS_COLOR = new RegExp(
  `^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})` +
    `|rgb\\(\\s*${BYTE}\\s*,\\s*${BYTE}\\s*,\\s*${BYTE}\\s*\\)` +
    `|rgba\\(\\s*${BYTE}\\s*,\\s*${BYTE}\\s*,\\s*${BYTE}\\s*,\\s*${ALPHA}\\s*\\))$`,
  'i'
);

/** Il colore se è un valore CSS ammesso, altrimenti `null` (il mark resta senza colore). */
export function safeCssColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return CSS_COLOR.test(trimmed) ? trimmed : null;
}

// Posizione dell'immagine rispetto al testo (attributo `align` di
// apps/management/src/lib/tiptap/documentImage.ts). Esce come classe, come
// l'allineamento del testo; le classi `img-*` sono in DocumentDetail.module.scss.
// Senza valore l'immagine resta nel testo, come prima.
export const IMAGE_ALIGN_CLASSES: Record<string, string> = {
  left: 'img-left',
  center: 'img-center',
  right: 'img-right'
};

/** Larghezza oltre la quale non ha senso fidarsi del valore: il sito la limita comunque a 100%. */
const MAX_IMAGE_WIDTH = 4000;

/**
 * Larghezza scelta trascinando le maniglie nell'editor, in px interi; `null` se
 * assente o non sensata. L'altezza non esce: la decide la proporzione
 * (`height: auto` sul sito), così un'immagine limitata dalla colonna non si deforma.
 */
export function imageWidth(value: unknown): number | null {
  const width = typeof value === 'string' ? Number(value) : value;
  if (typeof width !== 'number' || !Number.isFinite(width)) return null;
  const rounded = Math.round(width);
  return rounded >= 1 && rounded <= MAX_IMAGE_WIDTH ? rounded : null;
}

function imageToHtml(node: TipTapNode): string {
  const src = node.attrs?.src || '';
  const alt = node.attrs?.alt || '';
  const title = node.attrs?.title;
  const width = imageWidth(node.attrs?.width);
  const alignClass = IMAGE_ALIGN_CLASSES[String(node.attrs?.align ?? '')];

  let attrs = `src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"`;
  if (title) attrs += ` title="${escapeHtml(title)}"`;
  if (width) attrs += ` width="${width}"`;
  if (alignClass) attrs += ` class="${alignClass}"`;
  return `<img ${attrs}>`;
}

export const FONT_SIZE_CLASSES: Record<string, string> = {
  '0.85em': 'fs-sm',
  '1.2em': 'fs-lg',
  '1.5em': 'fs-xl',
  '2em': 'fs-xxl'
};

/**
 * Convert inline TipTap node to HTML (text with marks)
 */
function inlineNodeToHtml(node: TipTapNode): string {
  // Base text content
  let html = node.text ? escapeHtml(node.text) : '';

  // Handle inline nodes (hard break, image, etc.)
  if (node.type === 'hardBreak') {
    return '<br>';
  }

  if (node.type === 'image') {
    return imageToHtml(node);
  }

  // Handle nested content (for complex inline nodes)
  if (node.content && !node.text) {
    html = node.content.map(inlineNodeToHtml).join('');
  }

  // Apply marks (bold, italic, code, link, etc.)
  if (node.marks && node.marks.length > 0) {
    // Apply marks in reverse order (innermost first)
    for (const mark of [...node.marks].reverse()) {
      switch (mark.type) {
        case 'bold':
        case 'strong':
          html = `<strong>${html}</strong>`;
          break;
        case 'italic':
        case 'em':
          html = `<em>${html}</em>`;
          break;
        case 'code':
          html = `<code>${html}</code>`;
          break;
        case 'link': {
          const href = mark.attrs?.href || '#';
          const target = mark.attrs?.target;
          const rel = mark.attrs?.rel;
          let attrs = `href="${escapeHtml(href)}"`;
          if (target) attrs += ` target="${escapeHtml(target)}"`;
          if (rel) attrs += ` rel="${escapeHtml(rel)}"`;
          html = `<a ${attrs}>${html}</a>`;
          break;
        }
        case 'strike':
        case 'strikethrough':
          html = `<s>${html}</s>`;
          break;
        case 'underline':
          html = `<u>${html}</u>`;
          break;
        case 'subscript':
          html = `<sub>${html}</sub>`;
          break;
        case 'superscript':
          html = `<sup>${html}</sup>`;
          break;
        case 'highlight': {
          const color = safeCssColor(mark.attrs?.color);
          html = color
            ? `<mark style="background-color: ${color}">${html}</mark>`
            : `<mark>${html}</mark>`;
          break;
        }
        case 'textStyle': {
          // La dimensione esce come classe, non come `style`: il sanitizer di
          // apps/documents ammette `style` solo per i colori, quindi un
          // font-size inline non arriverebbe mai ai lettori. Valori fuori scala (es. i `12pt`
          // incollati da Word) vengono scartati.
          const classes: string[] = [];
          const fontSizeClass = FONT_SIZE_CLASSES[String(mark.attrs?.fontSize ?? '')];
          if (fontSizeClass) {
            classes.push(fontSizeClass);
          }

          const styles: string[] = [];
          const color = safeCssColor(mark.attrs?.color);
          if (color) {
            styles.push(`color: ${color}`);
          }

          if (classes.length > 0 || styles.length > 0) {
            const classAttr = classes.length > 0 ? ` class="${classes.join(' ')}"` : '';
            const styleAttr = styles.length > 0 ? ` style="${styles.join('; ')}"` : '';
            html = `<span${classAttr}${styleAttr}>${html}</span>`;
          }
          break;
        }
        // Ignore unknown marks
        default:
          break;
      }
    }
  }

  return html;
}

/**
 * Extract plain text from node (for heading text extraction)
 */
function extractTextContent(node: TipTapNode): string {
  if (node.text) {
    return node.text;
  }

  if (node.content && Array.isArray(node.content)) {
    return node.content.map(extractTextContent).join('');
  }

  return '';
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  return text.replace(/[&<>"']/g, char => map[char] || char);
}

/**
 * Generate URL-safe slug from heading text (same logic as ChunkParser)
 */
function generateSlug(text: string): string {
  return slugify(text, {
    lower: true,
    strict: true,
    remove: /[*+~.()'"!:@]/g
  });
}
