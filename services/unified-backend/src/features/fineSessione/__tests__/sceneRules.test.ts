/**
 * Regole delle scene: chi può essere riscritto dall'AI e cosa succede alle copie in una divisione.
 *
 *   npx tsx --test src/features/fineSessione/__tests__/sceneRules.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { canFillSummary, buildTranscript, fallbackTitle, isCopyLocked, planSplit, type SplitCopy } from '../utils/sceneRules';

const blank = { title: fallbackTitle('Pub'), summary: '', locationName: 'Pub' };
const copy = (characterId: string, extra: Partial<SplitCopy> = {}): SplitCopy => ({ _id: `c-${characterId}`, characterId, ...blank, ...extra });

describe('isCopyLocked', () => {
  it('vuota o scritta dall\'AI: riscrivibile', () => {
    assert.equal(isCopyLocked(blank), false);
    assert.equal(isCopyLocked({ ...blank, title: 'Notte', summary: 'testo', summaryGeneratedAt: new Date() }), false);
  });

  it('modificata dal giocatore: intoccabile, anche se svuotata o già generata', () => {
    assert.equal(isCopyLocked({ ...blank, editedAt: new Date() }), true);
    assert.equal(isCopyLocked({ ...blank, summary: 'mio', summaryGeneratedAt: new Date(), editedAt: new Date() }), true);
  });

  it('copie vecchie con un testo o un titolo propri: intoccabili', () => {
    assert.equal(isCopyLocked({ ...blank, summary: 'scritto prima' }), true);
    assert.equal(isCopyLocked({ ...blank, title: 'Il mio titolo' }), true);
  });
});

describe('planSplit', () => {
  it('chi è in entrambe: copia non modificata da rigenerare, più una nuova', () => {
    assert.deepEqual(planSplit([copy('a')], ['a'], ['a']), [
      { type: 'reset', copyId: 'c-a', characterId: 'a' },
      { type: 'create', characterId: 'a', scene: 'new' },
    ]);
  });

  it('chi è in entrambe con copia modificata: la sua resta com\'è', () => {
    assert.deepEqual(planSplit([copy('a', { editedAt: new Date() })], ['a'], ['a']), [{ type: 'create', characterId: 'a', scene: 'new' }]);
  });

  it('chi passa del tutto alla scena nuova porta con sé la copia; il testo suo non si azzera', () => {
    assert.deepEqual(planSplit([copy('a'), copy('b', { editedAt: new Date() })], [], ['a', 'b']), [
      { type: 'move', copyId: 'c-a', characterId: 'a', reset: true },
      { type: 'move', copyId: 'c-b', characterId: 'b', reset: false },
    ]);
  });

  it('chi resta: si rigenera solo se non modificata', () => {
    assert.deepEqual(planSplit([copy('a'), copy('b', { editedAt: new Date() })], ['a', 'b'], []), [{ type: 'reset', copyId: 'c-a', characterId: 'a' }]);
  });
});

describe('buildTranscript', () => {
  it('oltre il tetto tiene inizio e fine', () => {
    const t = buildTranscript([{ characterName: 'A', content: 'inizio' + 'x'.repeat(500) + 'fine' }], 100);
    assert.match(t, /^A: inizio/);
    assert.match(t, /fine$/);
    assert.ok(t.length < 160);
  });
});

describe('canFillSummary', () => {
  it('il riassunto vuoto si riempie anche se il giocatore ha cambiato solo il titolo', () => {
    assert.equal(canFillSummary({ title: 'Mio', editedAt: new Date() }), true);
  });

  it('non si riempie se c\'è già un testo o se il giocatore lo ha svuotato', () => {
    assert.equal(canFillSummary({ title: 'Mio', summary: 'scritto' }), false);
    assert.equal(canFillSummary({ title: 'Mio', summary: '', summaryEditedAt: new Date() }), false);
  });
});
