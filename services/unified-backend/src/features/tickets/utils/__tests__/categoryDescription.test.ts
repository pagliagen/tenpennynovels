/**
 * npx tsx --test src/features/tickets/utils/__tests__/categoryDescription.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withSanitizedDescription } from '../categoryDescription';

const CDN = 'https://cdn.example';

test('con l\'HTML il testo semplice si ricava da lì e l\'HTML resta', () => {
  const r = withSanitizedDescription({ label: 'X', description: 'ignorato', descriptionHtml: '<p>Descrivi <b>bene</b></p>' }, CDN);
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.body, { label: 'X', description: 'Descrivi bene', descriptionHtml: '<p>Descrivi <b>bene</b></p>' });
});

test('un testo semplice da solo azzera l\'HTML', () => {
  const r = withSanitizedDescription({ description: 'Solo testo' }, CDN);
  assert.deepEqual(r.ok && r.body, { description: 'Solo testo', descriptionHtml: '' });
});

test('senza descrizione il corpo non cambia (la modifica parziale non la tocca)', () => {
  const body = { label: 'Nuova etichetta' };
  assert.deepEqual(withSanitizedDescription(body, CDN), { ok: true, body });
});

test('toglie i tag pericolosi e rifiuta un testo troppo lungo', () => {
  const r = withSanitizedDescription({ descriptionHtml: '<p>ok</p><script>alert(1)</script>' }, CDN);
  assert.ok(r.ok && !String((r.body as { descriptionHtml: string }).descriptionHtml).includes('script'));
  assert.equal(withSanitizedDescription({ description: 'a'.repeat(601) }, CDN).ok, false);
});
