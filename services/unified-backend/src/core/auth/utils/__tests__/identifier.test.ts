import test from 'node:test';
import assert from 'node:assert/strict';
import { emailCandidates, identifierFilter } from '../identifier';

test('Gmail coi punti trova anche la forma salvata senza', () => {
  assert.deepEqual(emailCandidates(' Linda.Rossi@Gmail.com '), ['linda.rossi@gmail.com', 'lindarossi@gmail.com']);
});

test('gli altri domini restano invariati', () => {
  assert.deepEqual(emailCandidates('linda.rossi@example.com'), ['linda.rossi@example.com']);
});

test('senza chiocciola si cerca lo username', () => {
  assert.deepEqual(identifierFilter('Linda-R'), { username: 'linda-r' });
});
