import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickReusableAnswer, type ReusableEntry } from '../reusableAnswer';

const source = { heading: 'Contesto', title: 'Storia', fullPath: '/ambientazione/storia' };
const base: ReusableEntry = { status: 'valid', route: 'synthesis', answer: 'Risposta generata.', sources: [source], linkedCount: 0 };

test('da valutare: mai riusata, nemmeno con testo scritto o sezioni collegate', () => {
  assert.equal(pickReusableAnswer({ ...base, status: 'pending' }), null);
  assert.equal(pickReusableAnswer({ ...base, status: 'pending', correctedAnswer: 'Giusta.', linkedCount: 2 }), null);
});

test('valida senza correzione: la risposta generata con le sue fonti', () => {
  assert.deepEqual(pickReusableAnswer(base), { kind: 'answer', answer: 'Risposta generata.', storedSources: [source] });
});

test('la risposta scritta a mano vince, senza le fonti della generata', () => {
  assert.deepEqual(pickReusableAnswer({ ...base, correctedAnswer: '  Londra, 1895.  ' }), { kind: 'answer', answer: 'Londra, 1895.', storedSources: [] });
  assert.deepEqual(pickReusableAnswer({ ...base, status: 'invalid', correctedAnswer: 'Londra, 1895.', linkedCount: 1 }), { kind: 'answer', answer: 'Londra, 1895.', storedSources: [] });
});

test('non valida senza correzione e senza sezioni: si risponde come sempre', () => {
  assert.equal(pickReusableAnswer({ ...base, status: 'invalid' }), null);
  assert.equal(pickReusableAnswer({ ...base, status: 'invalid', correctedAnswer: '   ' }), null);
});

test('non valida con sezioni collegate: il modello risponde da quelle sezioni', () => {
  assert.deepEqual(pickReusableAnswer({ ...base, status: 'invalid', linkedCount: 1 }), { kind: 'context' });
  assert.deepEqual(pickReusableAnswer({ ...base, status: 'invalid', correctedAnswer: '  ', linkedCount: 2 }), { kind: 'context' });
});

test('valida ma senza testo (link diretto, nessuna risposta): con sezioni è contesto, senza niente', () => {
  assert.equal(pickReusableAnswer({ ...base, route: 'direct', answer: '', sources: [] }), null);
  assert.deepEqual(pickReusableAnswer({ ...base, route: 'no_answer', answer: '   ', linkedCount: 1 }), { kind: 'context' });
});

test('valida con risposta generata E sezioni collegate: vincono le sezioni (un «non lo so» confermato non le scavalca)', () => {
  assert.deepEqual(pickReusableAnswer({ ...base, answer: 'Mi dispiace, non dispongo di questa informazione.', linkedCount: 1 }), { kind: 'context' });
  assert.deepEqual(pickReusableAnswer({ ...base, linkedCount: 2 }), { kind: 'context' });
});

test('la risposta scritta a mano vince anche sulle sezioni collegate', () => {
  assert.deepEqual(pickReusableAnswer({ ...base, correctedAnswer: 'Londra, 1895.', linkedCount: 2 }), { kind: 'answer', answer: 'Londra, 1895.', storedSources: [] });
});
