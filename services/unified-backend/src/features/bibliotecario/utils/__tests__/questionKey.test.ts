import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_QUESTION_CHARS, normalizeQuestion, questionKey } from '../questionKey';

test('punteggiatura, maiuscole e accenti non cambiano la chiave', () => {
  const a = normalizeQuestion('In che anno si ambienta il gioco?');
  const b = normalizeQuestion('  in che anno si ambienta il gioco  ');
  assert.equal(a, 'in che anno si ambienta il gioco');
  assert.equal(a, b);
  assert.equal(normalizeQuestion('Perché è così?'), normalizeQuestion('perche e cosi'));
  assert.equal(questionKey(a, 'ambientazione'), questionKey(b, 'ambientazione'));
});

test('la stessa domanda in sezioni diverse è una voce diversa', () => {
  const n = normalizeQuestion('Come si lotta?');
  assert.notEqual(questionKey(n, ''), questionKey(n, 'regolamento'));
  assert.notEqual(questionKey(n, 'ambientazione'), questionKey(n, 'regolamento'));
});

test('domande diverse non collidono', () => {
  assert.notEqual(
    questionKey(normalizeQuestion('Come si lotta?'), ''),
    questionKey(normalizeQuestion('Come si guarisce?'), ''),
  );
});

test('un testo lunghissimo viene troncato prima di normalizzare', () => {
  assert.ok(normalizeQuestion('a'.repeat(MAX_QUESTION_CHARS * 5)).length <= MAX_QUESTION_CHARS);
});

test('solo simboli → vuoto (non si archivia)', () => {
  assert.equal(normalizeQuestion('???!!'), '');
});
