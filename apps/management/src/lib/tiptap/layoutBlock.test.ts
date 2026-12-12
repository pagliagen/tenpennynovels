import fs from 'node:fs';
import path from 'node:path';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';

import { LAYOUT_COLUMN_CLASS, LAYOUT_VARIANTS, LayoutBlock, LayoutColumn } from './layoutBlock';

const root = path.resolve(__dirname, '../../../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

function makeEditor(content: string) {
  return new Editor({ extensions: [StarterKit, Table, TableRow, TableCell, TableHeader, LayoutBlock, LayoutColumn], content });
}

describe('layoutBlock: registro allineato', () => {
  it('stesse varianti e classi di HtmlGenerator e del sanitizer del sito', () => {
    const backend = read('services/unified-backend/src/features/documenti/services/HtmlGenerator.ts');
    const site = read('apps/documents/src/lib/sanitizeDocumentHtml.ts');
    for (const { value, cls } of LAYOUT_VARIANTS) {
      const key = /^[a-z]+$/.test(value) ? value : `'${value}'`;
      expect(backend).toContain(`${key}: '${cls}'`);
      expect(site).toContain(`'${cls}'`);
    }
    expect(backend).toContain(`LAYOUT_COLUMN_CLASS = '${LAYOUT_COLUMN_CLASS}'`);
    expect(site).toContain(`'${LAYOUT_COLUMN_CLASS}'`);
  });
});

describe('layoutBlock: schema e comandi', () => {
  const COL = 'data-layout-col=""';

  it('la selezione diventa la prima colonna e si aggiungono quelle vuote', () => {
    const editor = makeEditor('<p>uno</p><p>due</p>');
    editor.commands.selectAll();
    expect(editor.commands.setLayoutBlock('cols-2')).toBe(true);
    expect(editor.getHTML()).toBe(
      `<div data-layout="cols-2" class="blk-cols-2"><div ${COL} class="blk-col"><p>uno</p><p>due</p></div><div ${COL} class="blk-col"><p></p></div></div><p></p>`
    );
  });

  it('3 colonne = 3 colonne; riquadro = 1', () => {
    for (const [variant, n] of [['cols-3', 3], ['callout', 1]] as const) {
      const editor = makeEditor('<p>uno</p>');
      editor.commands.selectAll();
      editor.commands.setLayoutBlock(variant);
      expect(editor.getHTML().split('class="blk-col"').length - 1).toBe(n);
    }
  });

  it('Quote: tre parti fisse, non si aggiungono né si tolgono colonne', () => {
    const editor = makeEditor('<p>testo</p>');
    editor.commands.selectAll();
    expect(editor.commands.setLayoutBlock('quote')).toBe(true);
    expect(editor.getHTML()).toContain('class="blk-quote"');
    expect(editor.getHTML().split('class="blk-col"').length - 1).toBe(3);
    expect(editor.commands.addLayoutColumn()).toBe(false);
    expect(editor.commands.removeLayoutColumn()).toBe(false);
    expect(editor.getHTML().split('class="blk-col"').length - 1).toBe(3);
  });

  it('+ colonna e − colonna; l\'ultima colonna rimasta toglie il blocco', () => {
    const editor = makeEditor('<p>uno</p>');
    editor.commands.selectAll();
    editor.commands.setLayoutBlock('row');
    editor.commands.addLayoutColumn();
    expect(editor.getHTML().split('class="blk-col"').length - 1).toBe(3);
    editor.commands.removeLayoutColumn();
    editor.commands.removeLayoutColumn();
    expect(editor.getHTML().split('class="blk-col"').length - 1).toBe(1);
    editor.commands.removeLayoutColumn();
    expect(editor.getHTML()).not.toContain('blk-');
  });

  it('− colonna toglie solo quella del cursore e lascia le altre', () => {
    const editor = makeEditor('<p>uno</p>');
    editor.commands.selectAll();
    editor.commands.setLayoutBlock('cols-3');
    editor.commands.addLayoutColumn(); // dopo la prima: [uno, nuova, vuota, vuota]
    editor.commands.insertContent('centro');
    editor.commands.removeLayoutColumn();
    expect(editor.getText()).toContain('uno');
    expect(editor.getText()).not.toContain('centro');
    expect(editor.getHTML().split('class="blk-col"').length - 1).toBe(3);
  });

  it('cambia variante se ci si è già dentro; togli layout rimette il contenuto in fila', () => {
    const editor = makeEditor('<p>uno</p><p>due</p>');
    editor.commands.selectAll();
    editor.commands.setLayoutBlock('row');
    editor.commands.setLayoutBlock('callout');
    expect(editor.getHTML()).toContain('blk-callout');
    expect((editor.getHTML().match(/layout="/g) ?? []).length).toBe(1);
    editor.commands.unsetLayoutBlock();
    expect(editor.getHTML()).toBe('<p>uno</p><p>due</p><p></p><p></p>'.replace('<p></p><p></p>', '<p></p><p></p>'));
  });

  it('rilegge dall\'HTML solo i div con classe del registro', () => {
    const editor = makeEditor(
      `<div class="blk-row"><div class="${LAYOUT_COLUMN_CLASS}"><p>a</p></div></div><div class="evil"><p>b</p></div>`
    );
    expect(editor.getHTML()).toContain('<div data-layout="row" class="blk-row">');
    expect(editor.getHTML()).toContain('<p>b</p>');
    expect(editor.getHTML()).not.toContain('evil');
  });

  it('non contiene titoli: un H2 nella selezione impedisce di avvolgere', () => {
    const editor = makeEditor('<h2>Titolo</h2><p>testo</p>');
    editor.commands.selectAll();
    expect(editor.commands.setLayoutBlock('row')).toBe(false);
  });
});
