import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clampSkillTotal, parseSkillTotal, requiredBonusCost, settleSkillTotal } from '../skillInput';
import { computeSkillPoolUsage, computeSkillPools, remainingSkillPoints } from '../skillPools';

describe('parseSkillTotal', () => {
  it('legge gli interi e scarta il resto', () => {
    assert.equal(parseSkillTotal('75'), 75);
    assert.equal(parseSkillTotal(' 7 '), 7);
    assert.equal(parseSkillTotal(''), null);
    assert.equal(parseSkillTotal('abc'), null);
    assert.equal(parseSkillTotal('7.5'), null);
  });
});

describe('clampSkillTotal / settleSkillTotal', () => {
  it('porta il valore nei limiti', () => {
    assert.equal(clampSkillTotal(5, 25, 85), 25);
    assert.equal(clampSkillTotal(99, 25, 85), 85);
    assert.equal(clampSkillTotal(60, 25, 85), 60);
  });
  it('con tetto sotto il minimo vince il minimo (bonus professione oltre il cap)', () => {
    assert.equal(clampSkillTotal(40, 90, 85), 90);
  });
  it('campo svuotato: torna al valore salvato, non a 0', () => {
    assert.equal(settleSkillTotal('', 40, 25, 85), 40);
    assert.equal(settleSkillTotal('x', 40, 25, 85), 40);
  });
  it('«7» scritto mentre si vuole «75» si corregge solo all\'uscita', () => {
    assert.equal(settleSkillTotal('7', 40, 25, 85), 25);
    assert.equal(settleSkillTotal('75', 40, 25, 85), 75);
  });
});

describe('requiredBonusCost', () => {
  it('Artista: costi degli slot a scelta e della lingua', () => {
    assert.equal(requiredBonusCost(5, 30), 25); // Pittura, Scultura, Raggirare, Storia
    assert.equal(requiredBonusCost(15, 30), 15); // Ammaliare, Intimidire
    assert.equal(requiredBonusCost(10, 30), 20); // Persuadere, Empatia
    assert.equal(requiredBonusCost(1, 30), 29); // Lingua straniera
    assert.equal(requiredBonusCost(40, 30), 0);
  });
});

describe('remainingSkillPoints', () => {
  const stats = { strength: 50, constitution: 50, size: 50, dexterity: 50, appearance: 50, intelligence: 50, power: 50, education: 50 };
  const occupation = { occupationSkillIds: ['a'], requiredPlaceholderSkills: [] } as never;
  const pools = computeSkillPools(stats, null);

  it('a inizio step restano tutti i punti (500 con EDU e INT a 50)', () => {
    const usage = computeSkillPoolUsage({}, [], occupation, pools);
    assert.equal(pools.totalPool, 500);
    assert.equal(remainingSkillPoints(pools, usage), 500);
  });
  it('conta i punti obbligatori già detratti e va sotto zero se si sfora', () => {
    const skills = { a: { base: 5, requiredBonus: 25, manualPoints: 0, occupationBonus: 0, total: 30 } };
    assert.equal(remainingSkillPoints(pools, computeSkillPoolUsage(skills, [], occupation, pools)), 475);
    const over = { a: { base: 5, requiredBonus: 0, manualPoints: 600, occupationBonus: 0, total: 605 } };
    assert.equal(remainingSkillPoints(pools, computeSkillPoolUsage(over, [], occupation, pools)), -100);
  });
});
