import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateHtml, LAYOUT_BLOCK_CLASSES, LAYOUT_COLUMN_CLASS } from '../HtmlGenerator';

const doc = (variant: unknown) => ({
  type: 'doc',
  content: [
    {
      type: 'layoutBlock',
      attrs: { variant },
      content: [
        { type: 'layoutColumn', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'uno' }] }] },
        {
          type: 'layoutColumn',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'due' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'tre' }] }
          ]
        }
      ]
    }
  ]
});

describe('HtmlGenerator: blocchi di layout', () => {
  for (const [variant, cls] of Object.entries(LAYOUT_BLOCK_CLASSES)) {
    it(`${variant} → div class="${cls}" con i figli`, () => {
      const col = LAYOUT_COLUMN_CLASS;
      assert.equal(
        generateHtml(doc(variant)),
        `<div class="${cls}"><div class="${col}"><p>uno</p></div><div class="${col}"><p>due</p><p>tre</p></div></div>`
      );
    });
  }

  it('variante sconosciuta o con codice dentro: niente div, contenuto salvo', () => {
    for (const v of ['nope', null, undefined, 'row" onclick="x', 7]) {
      const html = generateHtml(doc(v));
      assert.doesNotMatch(html, /blk-(row|cols|callout)|onclick/, String(v));
      assert.match(html, /<p>uno<\/p>/);
    }
  });
});
