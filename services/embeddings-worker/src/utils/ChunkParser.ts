/**
 * ChunkParser Service
 *
 * Parses TipTap Delta JSON and extracts semantic chunks (H2 sections).
 * Converts formatted content → plain text for embeddings.
 *
 * Usage:
 *   const chunks = parseChunks(contentDelta);
 *   // Returns array of ParsedChunk with heading, slug, content (plain text)
 */

import slugify from 'slugify';

export interface ParsedChunk {
  heading: string;        // "Le abitazioni"
  slug: string;           // "le-abitazioni" (kebab-case, URL-safe)
  content: string;        // Plain text (NO formatting)
  headingLevel: 2 | 3;    // H2 + H3 (H1 reserved for document title)
  order: number;          // 0, 1, 2...
  parentSlug?: string;    // For H3: reference to parent H2 slug
}

interface TipTapNode {
  type: string;
  attrs?: Record<string, any>;
  content?: TipTapNode[];
  text?: string;
  marks?: any[];
}

interface TipTapDelta {
  type: 'doc';
  content?: TipTapNode[];
}

/**
 * Main parser function - extracts chunks from TipTap Delta JSON
 */
export function parseChunks(contentDelta: any): ParsedChunk[] {
  return parseDeltaChunks(contentDelta);
}

/**
 * Parse TipTap Delta JSON → semantic chunks (H2)
 */
function parseDeltaChunks(delta: TipTapDelta): ParsedChunk[] {
  const chunks: ParsedChunk[] = [];
  let currentChunk: Partial<ParsedChunk> | null = null;
  let chunkOrder = 0;
  let introContent = '';  // NEW: Buffer for content before first heading
  let currentH2Slug: string | null = null;  // Track current H2 for H3 parent references

  const nodes = delta.content || [];

  for (const node of nodes) {
    // Check if node is a heading (H2 only - H1 reserved for document title)
    const isHeading = node.type === 'heading';
    const level = node.attrs?.level;

    if (isHeading && level === 2) {
      // SAVE previous chunk
      if (currentChunk && currentChunk.heading) {
        chunks.push(currentChunk as ParsedChunk);
      }

      // If we have accumulated intro content, create a separate chunk for it FIRST
      if (introContent.trim() && chunks.length === 0) {
        chunks.push({
          heading: '',  // EMPTY - content before first heading has NO title
          slug: 'intro-content',
          content: introContent.trim(),
          headingLevel: 2,
          order: chunkOrder++
        });
        introContent = '';  // Clear buffer
      }

      // START new chunk
      const headingText = extractTextFromNode(node).trim();
      const slug = generateSlug(headingText);
      currentH2Slug = slug;  // Track current H2 for H3 parent references

      currentChunk = {
        heading: headingText,
        slug: slug,
        content: '',  // Start with empty content (intro already saved separately)
        headingLevel: level,
        order: chunkOrder++
      };
    } else if (isHeading && level === 3) {
      // SAVE previous chunk (H2 or H3)
      if (currentChunk && currentChunk.heading) {
        chunks.push(currentChunk as ParsedChunk);
      }

      // START new H3 chunk
      const headingText = extractTextFromNode(node).trim();
      const slug = generateSlug(headingText);

      currentChunk = {
        heading: headingText,
        slug: slug,
        content: '',
        headingLevel: 3,
        order: chunkOrder++,
        parentSlug: currentH2Slug ?? undefined  // Link to parent H2
      };
    } else {
      // Extract text from node
      const text = extractTextFromNode(node);

      if (currentChunk) {
        // Accumulate content for current chunk
        if (text.trim()) {
          currentChunk.content += text + '\n';
        }
      } else {
        // No chunk yet - accumulate in pre-heading buffer
        if (text.trim()) {
          introContent += text + '\n';
        }
      }
    }
  }

  // SAVE last chunk
  if (currentChunk && currentChunk.heading) {
    // Trim final content
    if (currentChunk.content) {
      currentChunk.content = currentChunk.content.trim();
    }
    chunks.push(currentChunk as ParsedChunk);
  }

  // Fallback: no headings found → single chunk with all content
  if (chunks.length === 0) {
    const plainText = extractAllText(delta);
    if (plainText.trim()) {
      chunks.push({
        heading: 'Contenuto principale',
        slug: 'contenuto-principale',
        content: plainText.trim(),
        headingLevel: 2,
        order: 0
      });
    }
  }

  return chunks;
}

/**
 * Extract plain text from TipTap node (recursive)
 */
function extractTextFromNode(node: TipTapNode): string {
  // Direct text node
  if (node.text) {
    return node.text;
  }

  // Node with content children. Se i figli sono blocchi (paragrafi dentro una
  // citazione o un blocco di layout) vanno separati, altrimenti l'ultima parola
  // di uno si incolla alla prima del successivo ("unocolonna").
  if (node.content && Array.isArray(node.content)) {
    const children = node.content as TipTapNode[];
    const inline = children.every((c) => c.type === 'text' || c.type === 'hardBreak' || c.type === 'image');
    return children.map(extractTextFromNode).join(inline ? '' : '\n');
  }

  // Handle specific node types
  if (node.type === 'paragraph' || node.type === 'blockquote') {
    const text = node.content ? (node.content as TipTapNode[]).map(extractTextFromNode).join('') : '';
    return text + '\n';
  }

  if (node.type === 'bulletList' || node.type === 'orderedList') {
    const items = (node.content || []) as TipTapNode[];
    return items.map(extractTextFromNode).join('\n') + '\n';
  }

  if (node.type === 'listItem') {
    const text = node.content ? (node.content as TipTapNode[]).map(extractTextFromNode).join('') : '';
    return '• ' + text;
  }

  if (node.type === 'codeBlock') {
    const text = node.content ? (node.content as TipTapNode[]).map(extractTextFromNode).join('') : '';
    return text + '\n';
  }

  if (node.type === 'horizontalRule') {
    return '\n---\n';
  }

  // Unknown node type - try to extract text anyway
  if (node.content) {
    return (node.content as TipTapNode[]).map(extractTextFromNode).join('');
  }

  return '';
}

/**
 * Extract all text from Delta (for fallback)
 */
function extractAllText(delta: TipTapDelta): string {
  const nodes = delta.content || [];
  return nodes.map(extractTextFromNode).join('\n').trim();
}

/**
 * Generate URL-safe slug from heading text
 */
function generateSlug(text: string): string {
  return slugify(text, {
    lower: true,
    strict: true,
    remove: /[*+~.()'"!:@]/g
  });
}

/** Un pezzo di ParsedChunk dopo lo split per lunghezza: stesso heading/slug dei fratelli, indice di posizione. */
export interface ChunkPiece extends ParsedChunk {
  splitIndex: number;
  splitTotal: number;
}

/**
 * Spezza `content` in pezzi che stanno entro `maxChars`, tagliando a un
 * confine di paragrafo/frase quando possibile. A differenza di un troncamento
 * (che scarta il resto), qui il ciclo continua finché tutto `content` è stato
 * distribuito in qualche pezzo: nessun contenuto va perso, va solo diviso.
 */
function splitContentByBoundary(content: string, maxChars: number): string[] {
  if (content.length <= maxChars) return [content];

  const pieces: string[] = [];
  let remaining = content;

  while (remaining.length > maxChars) {
    const window = remaining.slice(0, maxChars);
    let cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('. '));
    if (cut < maxChars * 0.5) {
      cut = window.lastIndexOf(' ');
    }
    if (cut <= 0) cut = maxChars - 1; // nessun confine decente: taglio secco

    pieces.push(remaining.slice(0, cut + 1).trim());
    remaining = remaining.slice(cut + 1);
  }

  if (remaining.trim()) pieces.push(remaining.trim());
  return pieces;
}

/**
 * Se `chunk.content` supera `maxContentChars` (budget residuo dopo aver
 * sottratto title+heading dal limite del subprocess Python, vedi
 * config.embeddings.maxTextChars), lo spezza in più pezzi che condividono
 * `slug`— la chiave di riaggancio: chi legge (DocumentController.semanticSearch)
 * usa `{documentId, slug}` per recuperare TUTTI i pezzi e ricomporre la
 * sezione intera, indipendentemente da quale pezzo abbia fatto match nella
 * ricerca vettoriale. Se il chunk sta già nel budget, ritorna un singolo
 * pezzo con splitIndex 0 / splitTotal 1 — comportamento invariato per la
 * quasi totalità dei chunk.
 */
export function splitOversizedChunk(chunk: ParsedChunk, maxContentChars: number): ChunkPiece[] {
  if (chunk.content.length <= maxContentChars) {
    return [{ ...chunk, splitIndex: 0, splitTotal: 1 }];
  }

  const pieces = splitContentByBoundary(chunk.content, maxContentChars);
  return pieces.map((content, splitIndex) => ({
    ...chunk,
    content,
    splitIndex,
    splitTotal: pieces.length,
  }));
}

// ---------------------------------------------------------------------------
// Pezzi per la ricerca vettoriale
// ---------------------------------------------------------------------------

/**
 * Un vettore per sezione rappresenta male il testo lungo: il modello vecchio (paraphrase-MiniLM) leggeva solo
 * 128 token (~550 caratteri) e scartava il resto, e anche con un modello da 512 token un vettore unico media
 * argomenti diversi. Per questo la sezione si indicizza a pezzi (paragrafi) e il risultato si raggruppa di
 * nuovo per sezione. Il testo mandato al modello è `titolo\nintestazione\n\npezzo`.
 *
 * 450 è misurato (`npm run question:eval`, 57 domande etichettate del 2026-12-12): con e5-small 300 e 450
 * danno lo stesso r@1 (81%) e 450 ha la metà dei punti (544 contro 849 per 161 sezioni).
 */
export const VECTOR_PIECE_CHARS = 450;

export interface TextPiece {
  /** Testo del pezzo: sempre `content.slice(start, end)`. */
  text: string;
  /** Offset nel testo della sezione (`end` escluso). */
  start: number;
  end: number;
}

export interface PieceOptions {
  /** Lunghezza massima di un pezzo (un pezzo la supera solo per assorbire un resto minuscolo). */
  targetChars?: number;
  /** Un pezzo più corto di così viene unito al vicino: con il prefisso titolo+intestazione sarebbe solo rumore. */
  minChars?: number;
  /** Quanto testo del pezzo precedente si ripete all'inizio del successivo (0 = nessuna sovrapposizione). */
  overlapChars?: number;
}

interface Unit { start: number; end: number }

/** Righe non vuote di `content` con i loro offset. */
function lineUnits(content: string): Unit[] {
  const units: Unit[] = [];
  let cursor = 0;
  for (const line of content.split('\n')) {
    const lead = line.length - line.trimStart().length;
    const trimmed = line.trim();
    if (trimmed) units.push({ start: cursor + lead, end: cursor + lead + trimmed.length });
    cursor += line.length + 1;
  }
  return units;
}

/** Frasi di una riga lunga (con offset assoluti); una frase ancora troppo lunga si taglia a confine di parola. */
function sentenceUnits(content: string, line: Unit, maxChars: number): Unit[] {
  const text = content.slice(line.start, line.end);
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+["»”)]*)?\s*/g) ?? [text];
  const units: Unit[] = [];
  let offset = line.start;
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    const lead = sentence.length - sentence.trimStart().length;
    if (trimmed) {
      const start = offset + lead;
      const end = start + trimmed.length;
      if (trimmed.length <= maxChars) {
        units.push({ start, end });
      } else {
        let from = start;
        for (const cut of splitContentByBoundary(trimmed, maxChars)) {
          const at = content.indexOf(cut, from);
          const cutStart = at === -1 ? from : at;
          units.push({ start: cutStart, end: cutStart + cut.length });
          from = cutStart + cut.length;
        }
      }
    }
    offset += sentence.length;
  }
  return units;
}

/**
 * Spezza il testo di una sezione in pezzi adatti alla ricerca vettoriale.
 *
 * Si impacchettano righe (paragrafi, voci di elenco) consecutive fino a
 * `targetChars`; una riga più lunga si divide a confine di frase. I pezzi sono
 * fette contigue di `content`: gli offset sono esatti, il testo non si perde e
 * non si altera (senza sovrapposizione, ogni carattere sta in un solo pezzo).
 * Un resto più corto di `minChars` si unisce al pezzo vicino, che per questo
 * può superare `targetChars` di poco.
 */
export function splitIntoPieces(content: string, options: PieceOptions = {}): TextPiece[] {
  const target = options.targetChars ?? VECTOR_PIECE_CHARS;
  const minChars = options.minChars ?? Math.round(target * 0.3);
  const overlap = options.overlapChars ?? 0;

  const units = lineUnits(content).flatMap((line) =>
    line.end - line.start <= target ? [line] : sentenceUnits(content, line, target)
  );
  if (units.length === 0) return [];

  // Gruppi di unità consecutive, ciascuno entro `target` (misurato dal primo all'ultimo carattere).
  const groups: Unit[][] = [];
  let current: Unit[] = [];
  for (const unit of units) {
    const first = current[0];
    if (first && unit.end - first.start > target) {
      groups.push(current);
      current = [];
    }
    current.push(unit);
  }
  if (current.length) groups.push(current);

  const span = (group: Unit[]): number => (group[group.length - 1]?.end ?? 0) - (group[0]?.start ?? 0);

  // Un gruppo troppo corto si fonde con il successivo (o, se è l'ultimo, con il precedente).
  for (let i = 0; i < groups.length; ) {
    const group = groups[i];
    if (group && span(group) < minChars && groups.length > 1) {
      const into = i + 1 < groups.length ? i + 1 : i - 1;
      const neighbour = groups[into];
      if (neighbour) {
        groups[into] = into > i ? [...group, ...neighbour] : [...neighbour, ...group];
        groups.splice(i, 1);
        continue;
      }
    }
    i++;
  }

  return groups.map((group, index) => {
    let startUnit = group[0] as Unit;
    // Sovrapposizione: si riportano all'inizio le ultime unità intere del pezzo precedente.
    if (overlap > 0 && index > 0) {
      const previous = groups[index - 1] as Unit[];
      let carried = 0;
      for (let u = previous.length - 1; u >= 0; u--) {
        const unit = previous[u] as Unit;
        const length = unit.end - unit.start;
        if (carried + length > overlap) break;
        carried += length;
        startUnit = unit;
      }
    }
    const start = startUnit.start;
    const end = (group[group.length - 1] as Unit).end;
    return { text: content.slice(start, end), start, end };
  });
}
