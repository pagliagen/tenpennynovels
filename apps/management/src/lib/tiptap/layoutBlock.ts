/**
 * Blocco di layout dell'editor documenti: un `div` con una classe scelta da un
 * REGISTRO CHIUSO (niente classi né `style` liberi) che contiene COLONNE
 * esplicite (`layoutColumn`, un `div.blk-col`). Una colonna può avere più
 * paragrafi, elenchi, citazioni e tabelle, **mai titoli**: `ChunkParser`
 * (embedding) e l'indice ragionano sui titoli di primo livello, un H2 dentro
 * un `div` non aprirebbe una sezione.
 *
 * ⚠️ `LAYOUT_VARIANTS` e `LAYOUT_COLUMN_CLASS` vanno tenuti allineati con
 * `LAYOUT_BLOCK_CLASSES`/`LAYOUT_COLUMN_CLASS` in
 * `services/unified-backend/.../HtmlGenerator.ts`, `LAYOUT_CLASSES` in
 * `apps/documents/src/lib/sanitizeDocumentHtml.ts` e le classi `blk-*` negli
 * SCSS del sito e dell'editor (`layoutBlock.test.ts` verifica i primi due).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode, NodeType } from '@tiptap/pm/model';
import { Fragment } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { TextSelection } from '@tiptap/pm/state';

export const LAYOUT_VARIANTS = [
  { value: 'row', label: 'Affiancati', cls: 'blk-row', columns: 2, fixed: false },
  { value: 'cols-2', label: '2 colonne', cls: 'blk-cols-2', columns: 2, fixed: false },
  { value: 'cols-3', label: '3 colonne', cls: 'blk-cols-3', columns: 3, fixed: false },
  { value: 'callout', label: 'Riquadro', cls: 'blk-callout', columns: 1, fixed: false },
  // Foglietto: tre parti fisse (testo, fonte, luogo e data), impilate. Il numero
  // di colonne non si cambia: ogni parte ha un ruolo (e uno stile) suo.
  { value: 'quote', label: 'Quote (foglietto)', cls: 'blk-quote', columns: 3, fixed: true }
] as const;

/** Varianti con struttura fissa: niente «+ Colonna» / «− Colonna». */
export function isFixedLayout(variant: unknown): boolean {
  return LAYOUT_VARIANTS.some((v) => v.value === variant && v.fixed);
}

export const LAYOUT_COLUMN_CLASS = 'blk-col';

export type LayoutVariant = (typeof LAYOUT_VARIANTS)[number]['value'];

export function isLayoutVariant(value: unknown): value is LayoutVariant {
  return LAYOUT_VARIANTS.some((v) => v.value === value);
}

const BLOCK = 'layoutBlock';
const COLUMN = 'layoutColumn';

function variantFromElement(element: HTMLElement): LayoutVariant | null {
  const data = element.getAttribute('data-layout');
  if (isLayoutVariant(data)) return data;
  return LAYOUT_VARIANTS.find((v) => element.classList.contains(v.cls))?.value ?? null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    layoutBlock: {
      /** Avvolge la selezione in un blocco (la selezione è la prima colonna), o ne cambia la variante. */
      setLayoutBlock: (variant: LayoutVariant) => ReturnType;
      /** Toglie il blocco: il contenuto di tutte le colonne resta, una colonna dopo l'altra. */
      unsetLayoutBlock: () => ReturnType;
      /** Aggiunge una colonna vuota dopo quella del cursore. */
      addLayoutColumn: () => ReturnType;
      /** Toglie la colonna del cursore (l'ultima rimasta toglie il blocco). */
      removeLayoutColumn: () => ReturnType;
    };
  }
}

export const LayoutColumn = Node.create({
  name: COLUMN,
  content: '(paragraph | bulletList | orderedList | blockquote | table)+',
  defining: true,
  isolating: true,

  parseHTML() {
    return [{ tag: `div.${LAYOUT_COLUMN_CLASS}` }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-layout-col': '', class: LAYOUT_COLUMN_CLASS }), 0];
  }
});

export const LayoutBlock = Node.create({
  name: BLOCK,
  group: 'block',
  content: `${COLUMN}+`,
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      variant: {
        default: 'row',
        parseHTML: (element: HTMLElement) => variantFromElement(element) ?? 'row',
        renderHTML: () => ({})
      }
    };
  },

  parseHTML() {
    return [
      // Solo i div con una classe del registro: un div qualunque incollato
      // (da Word, dal web) resta trasparente invece di diventare un blocco.
      { tag: 'div', getAttrs: (element) => (variantFromElement(element as HTMLElement) ? null : false) }
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const variant = isLayoutVariant(node.attrs.variant) ? node.attrs.variant : 'row';
    const cls = LAYOUT_VARIANTS.find((v) => v.value === variant)?.cls;
    return ['div', mergeAttributes(HTMLAttributes, { 'data-layout': variant, class: cls }), 0];
  },

  addCommands() {
    return {
      setLayoutBlock:
        (variant) =>
        ({ state, tr, dispatch }) => {
          if (!isLayoutVariant(variant)) return false;
          const found = findLayoutBlock(state);
          if (found) {
            if (dispatch) dispatch(tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, variant }));
            return true;
          }
          const blockType = state.schema.nodes[BLOCK];
          const columnType = state.schema.nodes[COLUMN];
          const range = state.selection.$from.blockRange(state.selection.$to);
          if (!blockType || !columnType || !range) return false;

          const selected = state.doc.slice(range.start, range.end).content;
          // Un titolo (o altro non ammesso) nella selezione: niente wrapper inventati.
          if (!columnType.validContent(selected)) return false;

          const total = LAYOUT_VARIANTS.find((v) => v.value === variant)?.columns ?? 1;
          const columns = [columnType.create(null, selected)];
          for (let i = 1; i < total; i++) columns.push(emptyColumn(columnType, state));
          const block = blockType.create({ variant }, columns);
          if (!range.parent.canReplaceWith(range.startIndex, range.endIndex, blockType)) return false;

          if (dispatch) {
            tr.replaceWith(range.start, range.end, block);
            // Cursore in fondo alla prima colonna, dove si stava scrivendo.
            tr.setSelection(TextSelection.near(tr.doc.resolve(range.start + 2), 1));
            dispatch(tr);
          }
          return true;
        },

      unsetLayoutBlock:
        () =>
        ({ state, tr, dispatch }) => {
          const found = findLayoutBlock(state);
          if (!found) return false;
          const flat: ProseMirrorNode[] = [];
          found.node.forEach((column) => column.forEach((child) => flat.push(child)));
          if (dispatch) dispatch(tr.replaceWith(found.pos, found.pos + found.node.nodeSize, Fragment.fromArray(flat)));
          return true;
        },

      addLayoutColumn:
        () =>
        ({ state, tr, dispatch }) => {
          const col = findColumn(state);
          const block = findLayoutBlock(state);
          if (!col || !block || isFixedLayout(block.node.attrs.variant)) return false;
          const columnType = state.schema.nodes[COLUMN];
          if (!columnType) return false;
          const at = col.pos + col.node.nodeSize;
          if (dispatch) {
            tr.insert(at, emptyColumn(columnType, state));
            tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1), 1));
            dispatch(tr);
          }
          return true;
        },

      removeLayoutColumn:
        () =>
        ({ state, tr, dispatch, commands }) => {
          const col = findColumn(state);
          const found = findLayoutBlock(state);
          if (!col || !found || isFixedLayout(found.node.attrs.variant)) return false;
          if (found.node.childCount <= 1) return commands.unsetLayoutBlock();
          if (dispatch) {
            tr.delete(col.pos, col.pos + col.node.nodeSize);
            // Il cursore stava nella colonna tolta: va in quella vicina (la
            // precedente, o la nuova prima), altrimenti esce dal blocco.
            const isFirst = col.pos === found.pos + 1;
            tr.setSelection(
              isFirst
                ? TextSelection.near(tr.doc.resolve(col.pos + 1), 1)
                : TextSelection.near(tr.doc.resolve(col.pos), -1)
            );
            dispatch(tr);
          }
          return true;
        }
    };
  }
});

function emptyColumn(columnType: NodeType, state: EditorState): ProseMirrorNode {
  return columnType.create(null, state.schema.nodes.paragraph!.create());
}

/** Il nodo di tipo `name` più vicino al cursore, salendo dagli antenati. */
function findAncestor(state: EditorState, name: string): { node: ProseMirrorNode; pos: number } | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === name) return { node, pos: $from.before(depth) };
  }
  return null;
}

export const findColumn = (state: EditorState) => findAncestor(state, COLUMN);

/**
 * Il blocco che contiene la selezione. Non si usa `editor.isActive`: con una
 * selezione che copre l'intero blocco (selectAll) non lo riconosce.
 */
export function findLayoutBlock(state: EditorState): { node: ProseMirrorNode; pos: number } | null {
  const ancestor = findAncestor(state, BLOCK);
  if (ancestor) return ancestor;
  let found: { node: ProseMirrorNode; pos: number } | null = null;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
    if (!found && node.type.name === BLOCK) found = { node, pos };
    return false;
  });
  return found;
}
