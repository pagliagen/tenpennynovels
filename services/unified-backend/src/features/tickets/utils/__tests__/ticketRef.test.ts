import { test } from 'node:test';
import assert from 'node:assert/strict';
import { characterIdOf, ticketNumberOf } from '../ticketRef';

test('createdBy annidato (oggetto a mano)', () => {
  assert.equal(characterIdOf({ createdBy: { characterId: 'abc123' } }), 'abc123');
});
test('createdBy piatto (documento Mongoose)', () => {
  assert.equal(characterIdOf({ createdBy: 'abc123' }), 'abc123');
});
test('createdBy assente: undefined, non "undefined"', () => {
  assert.equal(characterIdOf({}), undefined);
});
test('numero ticket: esplicito o ultime 6 cifre di _id', () => {
  assert.equal(ticketNumberOf({ ticketNumber: 'X1' }), 'X1');
  assert.equal(ticketNumberOf({ _id: '64b7f0c2a1b2c3d4e5f6a7b8' }), 'F6A7B8');
});
