import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateReorder } from '../reorder';

const siblings = ['a', 'b', 'c'];

test('stesso insieme in altro ordine: valido', () => {
  assert.equal(validateReorder(siblings, ['c', 'a', 'b']), null);
});

test('lista vuota, non stringhe e doppioni rifiutati', () => {
  assert.ok(validateReorder(siblings, []));
  assert.ok(validateReorder(siblings, ['a', 'b', { $ne: null }]));
  assert.ok(validateReorder(siblings, ['a', 'a', 'b']));
});

test('elenco parziale, con estranei o con figli di un altro padre: rifiutato', () => {
  assert.ok(validateReorder(siblings, ['a', 'b']));
  assert.ok(validateReorder(siblings, ['a', 'b', 'c', 'd']));
  assert.ok(validateReorder(siblings, ['a', 'b', 'x']));
});
