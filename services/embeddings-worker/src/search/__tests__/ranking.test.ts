import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergeTiers } from '../keywordSearch';
import { mergeResults } from '../ranking';

const hit = (chunkId: string, rank: number, vectorScore?: number) => ({ chunkId, rank, vectorScore });

test('keyword-first: ogni corrispondenza per parola precede quelle solo per significato', () => {
  const keyword = [hit('a', 1), hit('b', 2), hit('c', 3)];
  const semantic = [hit('z', 1, 0.9), hit('c', 2, 0.8)];
  const merged = mergeResults(keyword, semantic, 10, 'keyword-first');
  assert.deepEqual(merged.map((m) => m.data.chunkId), ['a', 'b', 'c', 'z']);
  assert.equal(merged[2]!.vectorScore, 0.8);
  assert.equal(merged[3]!.keywordHit, false);
});

test('hybrid: resta la fusione a pari peso', () => {
  const merged = mergeResults([hit('a', 1), hit('c', 3)], [hit('z', 1, 0.9), hit('c', 2, 0.8)], 10, 'hybrid');
  assert.deepEqual(merged.map((m) => m.data.chunkId), ['c', 'a', 'z']);
});

test('fasce: una sezione resta nella fascia più alta e i rank sono progressivi', () => {
  const merged = mergeTiers([[{ chunkId: 'b' }], [{ chunkId: 'a' }, { chunkId: 'b' }]], 10);
  assert.deepEqual(merged, [{ chunkId: 'b', rank: 1 }, { chunkId: 'a', rank: 2 }]);
});

test('il pezzo che ha corrisposto per significato arriva fino al risultato, anche se la sezione è stata trovata pure per parola', () => {
  const merged = mergeResults(
    [{ chunkId: 'a', rank: 1 }],
    [{ chunkId: 'a', rank: 1, vectorScore: 0.8, matchStart: 400, matchEnd: 800 }, { chunkId: 'b', rank: 2, vectorScore: 0.7, matchStart: 0, matchEnd: 300 }],
    10,
    'hybrid'
  );
  const byId = Object.fromEntries(merged.map((m) => [m.data.chunkId, m]));
  assert.deepEqual([byId.a?.matchStart, byId.a?.matchEnd], [400, 800]);
  assert.deepEqual([byId.b?.matchStart, byId.b?.matchEnd], [0, 300]);
});
