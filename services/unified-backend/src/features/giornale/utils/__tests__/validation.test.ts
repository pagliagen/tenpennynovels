import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNewspaperBody, updateNewspaperBody } from '../validation';

test('crea: fine facoltativa, testo tagliato ai bordi', () => {
  const r = createNewspaperBody.parse({ text: '  Nebbia sul Tamigi  ', startsAt: '2026-12-18T10:00:00Z' });
  assert.equal(r.text, 'Nebbia sul Tamigi');
  assert.equal(r.endsAt, null);
});

test('crea: fine prima dell\'inizio rifiutata', () => {
  assert.equal(createNewspaperBody.safeParse({ text: 'x', startsAt: '2026-12-18T10:00:00Z', endsAt: '2026-12-18T09:00:00Z' }).success, false);
  assert.equal(createNewspaperBody.safeParse({ text: 'x', startsAt: '2026-12-18T10:00:00Z', endsAt: '2026-12-18T10:00:00Z' }).success, false);
});

test('crea: testo vuoto o troppo lungo rifiutato', () => {
  assert.equal(createNewspaperBody.safeParse({ text: '   ', startsAt: '2026-12-18T10:00:00Z' }).success, false);
  assert.equal(createNewspaperBody.safeParse({ text: 'a'.repeat(501), startsAt: '2026-12-18T10:00:00Z' }).success, false);
});

test('modifica: null toglie la scadenza, corpo vuoto rifiutato', () => {
  assert.equal(updateNewspaperBody.parse({ endsAt: null }).endsAt, null);
  assert.equal(updateNewspaperBody.safeParse({}).success, false);
});
