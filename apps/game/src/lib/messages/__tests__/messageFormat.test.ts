import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseMessage, splitByQuery, stripFormatting } from '../messageFormat';

test('tag annidati', () => {
  assert.deepEqual(parseMessage('a [b]x [i]y[/i][/b] c'), [
    { type: 'text', value: 'a ' },
    { type: 'b', children: [{ type: 'text', value: 'x ' }, { type: 'i', children: [{ type: 'text', value: 'y' }] }] },
    { type: 'text', value: ' c' },
  ]);
});

test('tag non chiuso resta testo', () => {
  assert.deepEqual(parseMessage('[b]aperto'), [{ type: 'text', value: '[b]aperto' }]);
});

test('link http valido, altri protocolli restano testo', () => {
  const nodes = parseMessage('vedi https://example.com/x e javascript:alert(1)');
  assert.equal(nodes.filter((n) => n.type === 'link').length, 1);
  assert.ok(!nodes.some((n) => n.type === 'link' && n.url.startsWith('javascript')));
});

test('strip e ricerca', () => {
  assert.equal(stripFormatting('[b]ciao[/b] [u]mondo[/u]'), 'ciao mondo');
  assert.deepEqual(splitByQuery('Ciao ciao', 'CIAO'), [
    { text: 'Ciao', match: true },
    { text: ' ', match: false },
    { text: 'ciao', match: true },
  ]);
});
