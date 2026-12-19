import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeRegex,
  isCharacterStatus,
  isCharacterType,
  isSocialClass,
  parsePagination,
  resolveSort,
  searchTokens
} from '../characterListQuery';

test('lo stato vale solo se è uno dei tre reali', () => {
  assert.equal(isCharacterStatus('pending'), true);
  for (const stato of ['rejected', 'active', 'inactive', '', undefined, 'PENDING']) {
    assert.equal(isCharacterStatus(stato), false, String(stato));
  }
});

test('il tipo e la classe sociale vanno in whitelist', () => {
  assert.equal(isCharacterType('pg_master'), true);
  assert.equal(isCharacterType('bot'), false);
  assert.equal(isSocialClass('working_class'), true);
  assert.equal(isSocialClass('Borghesia'), false);
});

test('senza ordinamento valido: creazione decrescente con spareggio', () => {
  assert.deepEqual(resolveSort(undefined, undefined), { createdAt: -1, _id: -1 });
  assert.deepEqual(resolveSort('$where', 'asc'), { createdAt: -1, _id: -1 });
  assert.deepEqual(resolveSort('user.username', 'asc'), { createdAt: -1, _id: -1 });
});

test('il nome ordina per nome e cognome, la direzione viene rispettata', () => {
  assert.deepEqual(resolveSort('fullName', 'asc'), { name: 1, surname: 1, _id: 1 });
  assert.deepEqual(resolveSort('fullName', 'desc'), { name: -1, surname: -1, _id: 1 });
  assert.deepEqual(resolveSort('metadata.submittedAt', 'asc'), { submittedAt: 1, _id: 1 });
  assert.deepEqual(resolveSort('age', 'qualsiasi'), { age: -1, _id: 1 });
});

test('la ricerca si divide in parole, ne accetta poche e poco lunghe', () => {
  assert.deepEqual(searchTokens('  Tibbi   Hawthorne '), ['Tibbi', 'Hawthorne']);
  assert.deepEqual(searchTokens('a b c d e f'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(searchTokens(''), []);
  assert.deepEqual(searchTokens({ $ne: 1 }), []);
  assert.ok(searchTokens('x'.repeat(500)).join('').length <= 80);
});

test('i caratteri speciali della ricerca non diventano una regex', () => {
  const rx = new RegExp(escapeRegex('a.b(c'), 'i');
  assert.equal(rx.test('a.b(c'), true);
  assert.equal(rx.test('axb(c'), false);
});

test('paginazione: valori sballati tornano ai default, la dimensione ha un tetto', () => {
  assert.deepEqual(parsePagination('abc', undefined), { page: 1, pageSize: 25, skip: 0 });
  assert.deepEqual(parsePagination('3', '10'), { page: 3, pageSize: 10, skip: 20 });
  assert.equal(parsePagination(1, 100000).pageSize, 100);
  assert.equal(parsePagination(-4, 0).page, 1);
});
