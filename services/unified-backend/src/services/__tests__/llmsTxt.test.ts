import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLlmsTxt } from '../llmsTxt';

const subtypes = [
  { _id: 'r', title: 'Regole', type: 'regolamento', order: 0 },
  { _id: 'a', title: 'Introduzione', type: 'ambientazione', order: 0 },
  { _id: 'vuoto', title: 'Senza documenti', type: 'ambientazione', order: 1 },
];
const documents = [
  { subtypeId: 'r', type: 'regolamento', path: 'regole/scontri', title: 'Scontri' },
  { subtypeId: 'a', type: 'ambientazione', path: 'introduzione/faq', title: 'FAQ', order: 2 },
  { subtypeId: 'a', type: 'ambientazione', path: 'introduzione/lore', title: '[Lore]\nantica', order: 1, description: 'Due\nrighe' },
];

test('raggruppa per sottotipo, ordina e salta le sezioni vuote', () => {
  const text = buildLlmsTxt('https://d.test', subtypes, documents);
  assert.ok(text.indexOf('## Ambientazione: Introduzione') < text.indexOf('## Regolamento: Regole'));
  assert.ok(text.indexOf('introduzione/lore') < text.indexOf('introduzione/faq'));
  assert.ok(text.includes('- [Lore antica](https://d.test/ambientazione/introduzione/lore): Due righe\n'));
  assert.ok(!text.includes('Senza documenti'));
});
