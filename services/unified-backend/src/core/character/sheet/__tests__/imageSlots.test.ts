import assert from 'node:assert/strict';
import { test } from 'node:test';

import { imageFieldsForSlot } from '../imageSlots';

test('ogni slot aggiorna solo il proprio campo', () => {
  assert.deepEqual(imageFieldsForSlot('avatar'), ['avatar']);
  assert.deepEqual(imageFieldsForSlot('profileImage'), ['profileImage']);
});

test('la foto di un PNG fittizio non tocca il personaggio', () => {
  assert.deepEqual(imageFieldsForSlot('png'), []);
});

test('slot assente o ignoto: rifiutato', () => {
  for (const slot of [undefined, '', 'both', 'toString', ['avatar']]) {
    assert.equal(imageFieldsForSlot(slot), null);
  }
});
