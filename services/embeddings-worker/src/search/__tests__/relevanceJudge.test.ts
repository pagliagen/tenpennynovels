import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildJudgePrompt, JUDGE_MAX_CANDIDATES, JUDGE_MAX_TEXT_CHARS, parseJudgement, parseJudgeRequest } from '../relevanceJudge';

const cand = (id: string, heading = '', text = 'testo') => ({ id, title: 'Doc', heading, text });

test('il prompt numera i candidati, tronca il testo e mette il titolo del documento', () => {
  const prompt = buildJudgePrompt(' Come si lotta? ', [cand('a', 'Attacco', 'x'.repeat(JUDGE_MAX_TEXT_CHARS + 50)), cand('b')]);
  assert.match(prompt, /^Domanda: Come si lotta\?\n\nParagrafi:\n\[0\] \(Doc › Attacco\) x+\n\[1\] \(Doc\) testo$/);
  assert.equal(prompt.split('\n')[3]!.length, '[0] (Doc › Attacco) '.length + JUDGE_MAX_TEXT_CHARS);
});

test('gli indici diventano id; fuori elenco, ripetuti o non interi si ignorano', () => {
  const list = [cand('a'), cand('b'), cand('c')];
  assert.deepEqual(parseJudgement({ pertinenti: [2, 0, 2, 7, -1, 1.5, '1'] }, list), ['c', 'a']);
  assert.deepEqual(parseJudgement({ pertinenti: [] }, list), []);
});

test('una risposta senza elenco non è un giudizio (null, non «nessuno pertinente»)', () => {
  assert.equal(parseJudgement({}, [cand('a')]), null);
  assert.equal(parseJudgement(null, [cand('a')]), null);
  assert.equal(parseJudgement({ pertinenti: 'tutti' }, [cand('a')]), null);
});

test('la richiesta ha limiti su domanda e numero di candidati', () => {
  assert.ok(parseJudgeRequest({ query: 'q', candidates: [cand('a')] }));
  assert.equal(parseJudgeRequest({ query: '', candidates: [cand('a')] }), null);
  assert.equal(parseJudgeRequest({ query: 'x'.repeat(301), candidates: [cand('a')] }), null);
  assert.equal(parseJudgeRequest({ query: 'q', candidates: [] }), null);
  assert.equal(parseJudgeRequest({ query: 'q', candidates: Array.from({ length: JUDGE_MAX_CANDIDATES + 1 }, (_, i) => cand(String(i))) }), null);
  assert.equal(parseJudgeRequest({ query: 'q', candidates: [{ id: 1, text: 't' }] }), null);
});
