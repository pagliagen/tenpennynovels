import assert from 'node:assert/strict';
import { test } from 'node:test';

import { splitIntoPieces, VECTOR_PIECE_CHARS } from '../ChunkParser';

const sentence = (n: number): string => `Questa è la frase numero ${n} del testo di prova, abbastanza lunga da pesare.`;
const paragraph = (from: number, count: number): string => Array.from({ length: count }, (_, i) => sentence(from + i)).join(' ');
const compact = (text: string): string => text.replace(/\s+/g, '');

test('un testo corto resta un solo pezzo', () => {
  const text = 'Ten Penny Novels è un gioco di ruolo horror investigativo PvE, ambientato nella Londra vittoriana del 1895.';
  const pieces = splitIntoPieces(text);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0]?.text, text);
  assert.deepEqual([pieces[0]?.start, pieces[0]?.end], [0, text.length]);
});

test('testo vuoto: nessun pezzo', () => {
  assert.deepEqual(splitIntoPieces(''), []);
  assert.deepEqual(splitIntoPieces('  \n \n'), []);
});

test('i pezzi sono fette contigue: gli offset ricompongono il testo, senza perdite né ripetizioni', () => {
  const content = [paragraph(1, 8), paragraph(9, 2), paragraph(11, 10), 'Una riga breve.', paragraph(21, 5)].join('\n');
  const pieces = splitIntoPieces(content);
  assert.ok(pieces.length > 4, `pezzi: ${pieces.length}`);
  for (const piece of pieces) assert.equal(content.slice(piece.start, piece.end), piece.text);
  for (let i = 1; i < pieces.length; i++) assert.ok((pieces[i] as { start: number }).start >= (pieces[i - 1] as { end: number }).end);
  assert.equal(compact(pieces.map((p) => p.text).join('')), compact(content));
});

test('nessun pezzo supera di molto il target', () => {
  const content = [paragraph(1, 12), paragraph(13, 9)].join('\n');
  for (const piece of splitIntoPieces(content)) assert.ok(piece.text.length <= VECTOR_PIECE_CHARS * 1.5, `pezzo di ${piece.text.length} caratteri`);
});

test('una riga lunghissima senza punteggiatura si taglia a confine di parola e non si perde', () => {
  const content = Array.from({ length: 300 }, (_, i) => `parola${i}`).join(' ');
  const pieces = splitIntoPieces(content);
  assert.ok(pieces.length > 1);
  assert.equal(compact(pieces.map((p) => p.text).join('')), compact(content));
  for (const piece of pieces) assert.ok(piece.text.length <= VECTOR_PIECE_CHARS * 1.5);
});

test('un resto minuscolo si unisce al vicino invece di diventare un pezzo a sé', () => {
  const content = `${paragraph(1, 5)}\nFine.`;
  const pieces = splitIntoPieces(content);
  assert.ok(!pieces.some((p) => p.text.length < 30), 'nessun pezzo-rumore');
  assert.equal(compact(pieces.map((p) => p.text).join('')), compact(content));
});

test('una prima frase breve non resta isolata (il caso della Presentazione)', () => {
  const content = `Ten Penny Novels è un gioco di ruolo horror investigativo PvE, ambientato nella Londra vittoriana del 1895.\n${paragraph(1, 6)}`;
  const first = splitIntoPieces(content)[0];
  assert.ok(first && first.text.length > 150);
  assert.ok(first.text.includes('1895'));
});

test('le voci di elenco sono righe: non si spezzano a metà', () => {
  const content = Array.from({ length: 30 }, (_, i) => `• voce ${i}: ${sentence(i)}`).join('\n');
  for (const piece of splitIntoPieces(content)) {
    for (const line of piece.text.split('\n')) assert.ok(/^• voce \d+:/.test(line), `riga spezzata: ${line.slice(0, 40)}`);
  }
});

test('la sovrapposizione ripete solo unità intere del pezzo precedente', () => {
  const content = [paragraph(1, 4), paragraph(5, 4), paragraph(9, 4)].join('\n');
  const plain = splitIntoPieces(content);
  const overlapped = splitIntoPieces(content, { overlapChars: 120 });
  assert.equal(overlapped.length, plain.length);
  assert.equal(overlapped[0]?.start, 0);
  for (let i = 1; i < overlapped.length; i++) {
    const current = overlapped[i] as { start: number; text: string };
    const before = plain[i - 1] as { end: number };
    assert.ok(current.start <= (plain[i] as { start: number }).start);
    assert.ok(before.end - current.start <= 120 + 1, 'sovrapposizione entro il limite');
  }
});
