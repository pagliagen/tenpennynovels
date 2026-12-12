import React from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Code2, Italic, List, ListOrdered, Quote, Redo2, RemoveFormatting, Strikethrough, Table2, Underline, Undo2
} from 'lucide-react';

import { findLayoutBlock, isLayoutVariant, LAYOUT_VARIANTS } from '@/lib/tiptap/layoutBlock';
import { toggleHeadingOnLine } from '@/lib/tiptap/hardBreaks';
import { CUSTOM_SIZE_VALUE, FONT_SIZES, isKnownFontSize, NORMAL_SIZE_VALUE } from '@/lib/tiptap/fontSizes';
import { ColorPopover } from './ColorPopover';
import { ImageBar } from './ImageBar';
import { LayoutBar } from './LayoutBar';
import { TableBar } from './TableBar';
import { ToolbarButton } from './ToolbarButton';
import { UrlPopover } from './UrlPopover';

import styles from './editorUi.module.scss';

type Block = 'p' | 'h2' | 'h3';

type Alignment = 'left' | 'center' | 'right' | 'justify';

const ALIGNMENTS: ReadonlyArray<{ value: Alignment; label: string; icon: typeof AlignLeft }> = [
  { value: 'left', label: 'Allinea a sinistra', icon: AlignLeft },
  { value: 'center', label: 'Centra', icon: AlignCenter },
  { value: 'right', label: 'Allinea a destra', icon: AlignRight },
  { value: 'justify', label: 'Giustifica', icon: AlignJustify }
];

/** Sinistra è il default: un blocco senza attributo è allineato a sinistra. */
function currentAlignment(editor: Editor): Alignment {
  for (const { value } of ALIGNMENTS) {
    if (value !== 'left' && editor.isActive({ textAlign: value })) return value;
  }
  return 'left';
}

function currentBlock(editor: Editor): Block {
  if (editor.isActive('heading', { level: 2 })) return 'h2';
  if (editor.isActive('heading', { level: 3 })) return 'h3';
  return 'p';
}

function changeBlock(editor: Editor, next: Block) {
  if (next === 'p') {
    // toggleHeading sul livello attivo riporta a paragrafo.
    const active = currentBlock(editor);
    if (active === 'h2') toggleHeadingOnLine(editor, 2);
    else if (active === 'h3') toggleHeadingOnLine(editor, 3);
    return;
  }
  toggleHeadingOnLine(editor, next === 'h2' ? 2 : 3);
}

function currentLayout(editor: Editor): string {
  const found = findLayoutBlock(editor.state);
  return found && isLayoutVariant(found.node.attrs.variant) ? found.node.attrs.variant : '';
}

function changeLayout(editor: Editor, value: string) {
  if (value === 'none') editor.chain().focus().unsetLayoutBlock().run();
  else if (isLayoutVariant(value)) editor.chain().focus().setLayoutBlock(value).run();
}

export const EditorToolbar: React.FC<{ editor: Editor }> = ({ editor }) => {
  const chain = () => editor.chain().focus();

  const fontSize = editor.getAttributes('textStyle').fontSize as string | undefined;
  const sizeSelectValue = !isKnownFontSize(fontSize) ? CUSTOM_SIZE_VALUE : fontSize ?? NORMAL_SIZE_VALUE;

  return (
    <>
      <div className={styles.toolbar} role="toolbar" aria-label="Formattazione">
        <ToolbarButton icon={Undo2} label="Annulla" onClick={() => chain().undo().run()} disabled={!editor.can().undo()} />
        <ToolbarButton icon={Redo2} label="Ripeti" onClick={() => chain().redo().run()} disabled={!editor.can().redo()} />

        <span className={styles.separator} />

        {/* H1 è riservato al titolo del documento: qui solo H2 e H3. */}
        <select
          className={styles.select}
          aria-label="Stile del paragrafo"
          value={currentBlock(editor)}
          onChange={(event) => changeBlock(editor, event.target.value as Block)}
        >
          <option value="p">Paragrafo</option>
          <option value="h2">Titolo 2</option>
          <option value="h3">Titolo 3</option>
        </select>

        <select
          className={styles.select}
          aria-label="Dimensione del carattere"
          value={sizeSelectValue}
          onChange={(event) => {
            const value = event.target.value;
            if (value === CUSTOM_SIZE_VALUE) return;
            if (value === NORMAL_SIZE_VALUE) chain().unsetFontSize().run();
            else chain().setFontSize(value).run();
          }}
        >
          {FONT_SIZES.map((size) => (
            <option key={size.label} value={size.value ?? NORMAL_SIZE_VALUE}>{size.label}</option>
          ))}
          {/* Documenti vecchi con una misura fuori scala: si mostra, non si perde in silenzio. */}
          {sizeSelectValue === CUSTOM_SIZE_VALUE && <option value={CUSTOM_SIZE_VALUE}>Personalizzata</option>}
        </select>

        <span className={styles.separator} />

        <ToolbarButton icon={Bold} label="Grassetto" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()} />
        <ToolbarButton icon={Italic} label="Corsivo" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()} />
        <ToolbarButton icon={Underline} label="Sottolineato" active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()} />
        <ToolbarButton icon={Strikethrough} label="Barrato" active={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()} />

        <span className={styles.separator} />

        <ColorPopover editor={editor} kind="text" />
        <ColorPopover editor={editor} kind="highlight" />
        <ToolbarButton
          icon={RemoveFormatting}
          label="Rimuovi formattazione"
          onClick={() => chain().unsetAllMarks().clearNodes().run()}
        />

        <span className={styles.separator} />

        {ALIGNMENTS.map(({ value, label, icon }) => (
          <ToolbarButton
            key={value}
            icon={icon}
            label={label}
            active={currentAlignment(editor) === value}
            // Sinistra toglie l'attributo invece di salvarlo: è il default del sito.
            onClick={() => (value === 'left' ? chain().unsetTextAlign().run() : chain().setTextAlign(value).run())}
          />
        ))}

        <span className={styles.separator} />

        <UrlPopover editor={editor} kind="link" />
        <UrlPopover editor={editor} kind="image" />

        <span className={styles.separator} />

        <ToolbarButton icon={List} label="Elenco puntato" active={editor.isActive('bulletList')} onClick={() => chain().toggleBulletList().run()} />
        <ToolbarButton icon={ListOrdered} label="Elenco numerato" active={editor.isActive('orderedList')} onClick={() => chain().toggleOrderedList().run()} />
        <ToolbarButton icon={Quote} label="Citazione" active={editor.isActive('blockquote')} onClick={() => chain().toggleBlockquote().run()} />
        <ToolbarButton icon={Code2} label="Blocco di codice" active={editor.isActive('codeBlock')} onClick={() => chain().toggleCodeBlock().run()} />
        <select
          className={styles.select}
          aria-label="Layout: avvolge i blocchi selezionati"
          title="Layout: avvolge i blocchi selezionati"
          value={currentLayout(editor)}
          onChange={(event) => changeLayout(editor, event.target.value)}
        >
          <option value="">Layout…</option>
          {LAYOUT_VARIANTS.map((v) => (
            <option key={v.value} value={v.value}>{v.label}</option>
          ))}
          {currentLayout(editor) && <option value="none">Togli layout</option>}
        </select>
        <ToolbarButton
          icon={Table2}
          label="Inserisci tabella"
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
      </div>

      {editor.isActive('image') && <ImageBar editor={editor} />}
      {editor.isActive('table') && <TableBar editor={editor} />}
      {findLayoutBlock(editor.state) && <LayoutBar editor={editor} />}
    </>
  );
};
