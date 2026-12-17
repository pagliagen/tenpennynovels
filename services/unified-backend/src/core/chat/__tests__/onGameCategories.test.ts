import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ON_GAME_CATEGORIES, PAIR_CATEGORIES, isOnGameCategory, pairKeyOf } from '../constants/onGameCategories';

test('pairKeyOf non dipende dall\'ordine', () => {
  assert.equal(pairKeyOf('b', 'a'), pairKeyOf('a', 'b'));
  assert.equal(pairKeyOf('a', 'b'), 'a:b');
});

test('isOnGameCategory accetta solo le 4 tipologie', () => {
  for (const c of ON_GAME_CATEGORIES) assert.ok(isOnGameCategory(c));
  for (const bad of ['letter', 'telegram', '', undefined, null, 3]) assert.ok(!isOnGameCategory(bad));
});

test('l\'evento non è una tipologia a coppia', () => {
  assert.ok(!PAIR_CATEGORIES.includes('evento'));
  assert.equal(PAIR_CATEGORIES.length, ON_GAME_CATEGORIES.length - 1);
});
