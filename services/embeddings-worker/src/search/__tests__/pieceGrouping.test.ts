import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupPiecesBySection, pieceFetchLimit } from '../pieceGrouping';

const point = (chunkId: string, score: number, pieceStart?: number, pieceEnd?: number) => ({
  score,
  payload: { chunkId, documentId: 'd', slug: chunkId, heading: chunkId.toUpperCase(), documentType: 'regolamento', pieceStart, pieceEnd }
});

test('i pezzi della stessa sezione diventano un solo risultato col coseno migliore', () => {
  const hits = groupPiecesBySection([point('a', 0.5, 0, 400), point('b', 0.7, 0, 300), point('a', 0.9, 400, 800), point('a', 0.6, 800, 1200)], 10);
  assert.deepEqual(hits.map((h) => [h.chunkId, h.vectorScore, h.rank]), [['a', 0.9, 1], ['b', 0.7, 2]]);
});

test('il pezzo vincente dice dove sta la corrispondenza', () => {
  const [hit] = groupPiecesBySection([point('a', 0.5, 0, 400), point('a', 0.9, 400, 800)], 10);
  assert.equal(hit?.matchStart, 400);
  assert.equal(hit?.matchEnd, 800);
});

test('un punto vecchio (uno per sezione, senza offset) funziona senza corrispondenza', () => {
  const [hit] = groupPiecesBySection([point('a', 0.5)], 10);
  assert.equal(hit?.matchStart, undefined);
  assert.equal(hit?.chunkId, 'a');
});

test('rispetta il limite e scarta i punti senza chunkId', () => {
  const hits = groupPiecesBySection([point('a', 0.9), point('b', 0.8), point('c', 0.7), { score: 1, payload: {} }, { score: 1 }], 2);
  assert.deepEqual(hits.map((h) => h.chunkId), ['a', 'b']);
});

test('si chiedono più pezzi che sezioni', () => {
  assert.equal(pieceFetchLimit(20), 80);
  assert.equal(pieceFetchLimit(3), 40);
});
