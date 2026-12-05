/**
 * Esecuzione: npx tsx --test src/lib/__tests__/search.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { searchTerms, splitByTerms } from '../search/highlight';
import { groupHits, hitKey, moveCursor, pathnameOf } from '../search/hits';

const hit = (id: string, anchor: string) => ({
  document: { _id: id },
  route: { anchor, fullPath: `/regolamento/${id}${anchor}` },
});

void test('raggruppa le sezioni per documento senza doppioni', () => {
  const groups = groupHits([hit('a', '#1'), hit('b', '#1'), hit('a', '#2'), hit('a', '#1')]);
  assert.deepEqual(groups.map((g) => g.map(hitKey)), [['a#1', 'a#2'], ['b#1']]);
});

void test('il cursore parte da nessuna selezione e gira', () => {
  assert.equal(moveCursor(-1, 1, 3), 0);
  assert.equal(moveCursor(-1, -1, 3), 2);
  assert.equal(moveCursor(2, 1, 3), 0);
  assert.equal(moveCursor(0, 1, 0), -1);
});

void test('pathnameOf toglie query e ancora', () => {
  assert.equal(pathnameOf('/regolamento/a/b?x=1#c'), '/regolamento/a/b');
});

void test('i termini ignorano punteggiatura, accenti e parole vuote', () => {
  assert.deepEqual(searchTerms('Come si calcola la Sanità?'), ['calcola', 'sanita']);
});

void test("l'evidenziazione ignora gli accenti e conserva il testo", () => {
  const segments = splitByTerms('La sanità è SANITA', ['sanita']);
  assert.deepEqual(segments.filter((s) => s.match).map((s) => s.text), ['sanità', 'SANITA']);
  assert.equal(segments.map((s) => s.text).join(''), 'La sanità è SANITA');
});

void test('termini sovrapposti non duplicano il testo', () => {
  const segments = splitByTerms('investigatore', ['investiga', 'gatore']);
  assert.equal(segments.map((s) => s.text).join(''), 'investigatore');
});

void test('testo con markup resta testo', () => {
  assert.deepEqual(splitByTerms('<img>', []), [{ text: '<img>', match: false }]);
});
