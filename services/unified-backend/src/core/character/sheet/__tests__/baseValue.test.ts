import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSkillBase, SKILL_BASE_FORMULA } from '../baseValue';

const stats = { dexterity: 55, education: 70 };

test('numeri e VALUE', () => {
  assert.equal(resolveSkillBase(25, stats), 25);
  assert.equal(resolveSkillBase('VALUE:15', stats), 15);
  assert.equal(resolveSkillBase('05', stats), 5);
});

test('formula sulla caratteristica, anche dimezzata per difetto', () => {
  assert.equal(resolveSkillBase('FORMULA:EDU', stats), 70);
  assert.equal(resolveSkillBase('FORMULA:DEX', stats), 55);
  assert.equal(resolveSkillBase('FORMULA:DEX/2', stats), 27);
});

test('senza caratteristiche o con valori illeggibili vale 0', () => {
  assert.equal(resolveSkillBase('FORMULA:DEX/2', undefined), 0);
  assert.equal(resolveSkillBase('boh', stats), 0);
  assert.equal(SKILL_BASE_FORMULA.test('FORMULA:DEX/0'), false);
});
