import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseChunks } from '../ChunkParser';

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const h2 = (text: string) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] });

describe('ChunkParser: contenitori di blocchi', () => {
  it('un blocco di layout non rompe le sezioni e separa i suoi paragrafi', () => {
    const chunks = parseChunks({
      type: 'doc',
      content: [
        h2('Sezione A'),
        p('prima'),
        { type: 'layoutBlock', attrs: { variant: 'cols-2' }, content: [p('colonna uno'), p('colonna due')] },
        h2('Sezione B'),
        p('dopo')
      ]
    });
    assert.deepEqual(chunks.map((c) => c.heading), ['Sezione A', 'Sezione B']);
    assert.match(chunks[0]!.content, /colonna uno\ncolonna due/);
    assert.doesNotMatch(chunks[0]!.content, /unocolonna/);
  });

  it('le voci di un elenco non si incollano', () => {
    const li = (t: string) => ({ type: 'listItem', content: [p(t)] });
    const chunks = parseChunks({
      type: 'doc',
      content: [h2('Elenco'), { type: 'bulletList', content: [li('alfa'), li('beta')] }]
    });
    assert.doesNotMatch(chunks[0]!.content, /alfabeta/);
  });
});
