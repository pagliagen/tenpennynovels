import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDossier, deterministicNotes } from '../dossier';
import { parseReview, quoteIsGenuine } from '../findings';

const input = {
  name: 'Edmund', age: 38, birthDate: '3/5/1857', occupation: 'Medico',
  background: { briefHistory: 'Figlio di un filatore di Leeds, Edmund studiò a Edimburgo e poi aprì un ambulatorio a Southwark.' },
};

test('il dossier non contiene età né data completa, solo l\'anno di nascita', () => {
  const { text } = buildDossier(input);
  assert.ok(text.includes('Anno di nascita: 1857'));
  assert.ok(!text.includes('3/5/1857') && !text.includes('Età'));
});

test('età incoerente con la data di nascita: la rileva il codice', () => {
  assert.equal(deterministicNotes(input, 1895).some((n) => n.code === 'age-mismatch'), false);
  assert.equal(deterministicNotes({ ...input, age: 20 }, 1895).some((n) => n.code === 'age-mismatch'), true);
  assert.equal(deterministicNotes(input, 1895).some((n) => n.code === 'sparse-background'), true);
});

test('una citazione inventata o nel campo sbagliato si scarta', () => {
  const dossier = buildDossier(input);
  const ok = { category: 'incoerenza', severity: 'media', field: 'briefHistory', quote: 'filatore di Leeds', observation: 'x', question: 'y' };
  const parsed = parseReview({ findings: [ok, { ...ok, quote: 'minatore del Galles' }, { ...ok, field: 'secrets' }, { ...ok, category: 'lacuna' }, { ...ok, quote: 'ok' }] }, dossier);
  assert.equal(parsed?.findings.length, 1);
  assert.equal(parsed?.dropped, 4);
});

test('output non valido = null, non «nessun rilievo»', () => {
  assert.equal(parseReview({ risposta: [] }, buildDossier(input)), null);
  assert.equal(quoteIsGenuine('Leeds', undefined), false);
});
