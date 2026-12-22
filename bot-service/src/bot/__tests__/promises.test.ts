import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heardLines, promiseLines, sharesGossip, withheldLine } from '../psyche/promises';

const now = new Date('2026-12-21T18:00:00Z');

test('fiducia: le voci solo a chi se l\'è guadagnata; la parola data salta se la fiducia è rotta', () => {
  assert.equal(sharesGossip({ trust: 49, suspicion: 30 }, 50), false);
  assert.equal(sharesGossip({ trust: 50, suspicion: 30 }, 50), true);
  assert.equal(sharesGossip({ trust: 90, suspicion: 70 }, 50), false);
  const p = { id: '1', botId: 'b', playerId: 'p1', playerName: 'Anna', about: 'Informare se si sente di Tom.', clues: [{ fromId: 'p2', fromName: 'Carlo', quote: 'visto su una chiatta', at: now }], createdAt: now };
  assert.match(promiseLines([p], 'p1').join(' '), /chiatta/);
  assert.doesNotMatch(promiseLines([p], 'p1', true).join(' '), /chiatta/);
  assert.deepEqual(promiseLines([p], 'p3', true), []);
});

test('voce pertinente ma fiducia scarsa: lo sa e non può negarlo; senza voce pertinente non dice nulla', () => {
  const heard = [{ id: '1', botId: 'b', fromId: 'p2', fromName: 'Carlo', quote: 'ho visto Tom Reed salire su una chiatta', at: now }];
  assert.match(withheldLine(heard, 'p1', 'Avete notizie di Tom Reed?').join(' '), /non dire di non saperne nulla/);
  assert.deepEqual(withheldLine(heard, 'p1', 'Un gin, per favore.'), []);
  assert.deepEqual(withheldLine(heard, 'p2', 'Tom Reed?'), [], 'a chi l\'ha detta non serve');
});

test('le voci non nominano chi le ha dette, e a chi le ha dette non si riferiscono', () => {
  const heard = [{ id: '1', botId: 'b', fromId: 'p2', fromName: 'Carlo Bianchi', knownAs: 'Carlo', quote: 'Carlo ha visto Tom Reed salire su una chiatta', at: now }];
  const lines = heardLines(heard, 'p1', 'Tom Reed chiatta').join(' ');
  assert.match(lines, /chiatta/);
  assert.doesNotMatch(lines, /Carlo/);
  assert.deepEqual(heardLines(heard, 'p2', 'Tom Reed'), []);
});
