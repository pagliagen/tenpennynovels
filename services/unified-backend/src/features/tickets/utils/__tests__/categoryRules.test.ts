import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCategorySchema, updateCategorySchema } from '../categoryRules';

const ok = { value: 'new_location_request', label: 'Nuova location', department: 'master', defaultPriority: 'low' };

test('categoria valida: i default riempiono i campi facoltativi', () => {
  const r = createCategorySchema.parse(ok);
  assert.equal(r.active, true);
  assert.equal(r.autoClose, false);
  assert.equal(r.description, '');
});
test('valore: solo minuscole, cifre e underscore', () => {
  for (const bad of ['Nuova', 'ab', '1abc', 'a b c', 'a-b-c', '']) {
    assert.equal(createCategorySchema.safeParse({ ...ok, value: bad }).success, false, bad);
  }
});
test('reparto e priorità fuori elenco sono rifiutati', () => {
  assert.equal(createCategorySchema.safeParse({ ...ok, department: 'boh' }).success, false);
  assert.equal(createCategorySchema.safeParse({ ...ok, defaultPriority: 'urgent' }).success, false);
});
test('chiusura automatica senza messaggio è rifiutata', () => {
  assert.equal(createCategorySchema.safeParse({ ...ok, autoClose: true }).success, false);
  assert.equal(createCategorySchema.safeParse({ ...ok, autoClose: true, autoCloseMessage: 'Chiuso' }).success, true);
});
test('modifica: serve almeno un campo e il valore non si cambia', () => {
  assert.equal(updateCategorySchema.safeParse({}).success, false);
  assert.equal(updateCategorySchema.safeParse({ label: 'Nuova etichetta' }).success, true);
  assert.equal('value' in (updateCategorySchema.parse({ label: 'Xx', value: 'altro' }) as object), false);
});
