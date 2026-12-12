import assert from 'node:assert/strict';
import { test } from 'node:test';

import { excerptAround } from '../sectionExcerpt';

const paragraphs = Array.from({ length: 40 }, (_, i) => `Paragrafo numero ${i}: ${'testo di riempimento '.repeat(8).trim()}.`);
const text = paragraphs.join('\n');

test('un testo che sta nel tetto resta intero', () => {
  assert.equal(excerptAround('breve', 0, 5, 100), 'breve');
});

test('senza punto di corrispondenza si parte dall\'inizio e si segnala il taglio', () => {
  const out = excerptAround(text, undefined, undefined, 500);
  assert.ok(out.startsWith('Paragrafo numero 0'));
  assert.ok(out.endsWith('…'));
  assert.ok(out.length <= 505);
});

test('la finestra contiene la corrispondenza anche in fondo al testo', () => {
  const at = text.indexOf('Paragrafo numero 35');
  const out = excerptAround(text, at, at + 100, 600);
  assert.ok(out.includes('Paragrafo numero 35'));
  assert.ok(out.startsWith('…'));
  assert.ok(out.length <= 610);
});

test('la finestra al centro tiene la corrispondenza, è testo originale e non parte a metà parola', () => {
  const at = text.indexOf('Paragrafo numero 20');
  const out = excerptAround(text, at, at + 120, 600);
  assert.ok(out.includes('Paragrafo numero 20: testo di riempimento'));
  const body = out.replace(/^…/, '').replace(/…$/, '');
  const from = text.indexOf(body);
  assert.ok(from >= 0, 'è una fetta del testo originale');
  assert.ok(from === 0 || /\s/.test(text[from - 1] ?? ''), 'inizia a un confine di parola');
  const to = from + body.length;
  assert.ok(to === text.length || /\s/.test(text[to] ?? '') || /[.\s]$/.test(body), 'finisce a un confine di parola');
});

test('offset incoerenti (oltre il testo) si ignorano', () => {
  const out = excerptAround(text, 999999, 1000010, 300);
  assert.ok(out.startsWith('Paragrafo numero 0'));
});
