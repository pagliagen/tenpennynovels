import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { anagraphicSchema, planStats, privateSchema, setSkillValue, statsSchema, toFieldUpdate } from '../masterEdit';

const character = {
  stats: { strength: 50, constitution: 50, size: 50 },
  derived: { hitPoints: 10, sanity: 33, bonusDamage: '0' },
  combat: { currentHP: 7, maxHP: 10 }
};
const derive = (s: Record<string, number>) => ({ hitPoints: Math.floor((s.constitution! + s.size!) / 10), sanity: 99, bonusDamage: '+1d4' });

describe('correzioni del master', () => {
  it('stringa vuota cancella, i campi non inviati non si toccano', () => {
    assert.deepEqual(toFieldUpdate(anagraphicSchema.parse({ height: '', weight: ' 70 ' })), { $set: { weight: '70' }, $unset: { height: 1 } });
    assert.deepEqual(toFieldUpdate(privateSchema.parse({ background: { secrets: 'x' } })), { $set: { 'background.secrets': 'x' }, $unset: {} });
  });

  it('rifiuta il nome utente, campi sconosciuti e date scritte male', () => {
    assert.equal(anagraphicSchema.safeParse({ name: 'altro' }).success, false);
    assert.equal(privateSchema.safeParse({ playerStatus: 'approved' }).success, false);
    assert.equal(privateSchema.safeParse({ birthDate: '1870-01-01' }).success, false);
    assert.equal(statsSchema.safeParse({ stats: { strength: 120 } }).success, false);
  });

  it('cambiando le statistiche le ferite restano e la SAN non si ricalcola', () => {
    const plan = planStats(character, { stats: { constitution: 80 } }, derive);
    assert.ok('set' in plan);
    assert.equal(plan.set['combat.maxHP'], 13);
    assert.equal(plan.set['combat.currentHP'], 10);
    assert.equal(plan.set['derived.bonusDamage'], '+1d4');
    assert.equal('derived.sanity' in plan.set, false);
  });

  it('i valori scritti a mano vincono; i PV non superano il massimo', () => {
    const plan = planStats(character, { currentHP: -2, sanity: 12, bonusDamage: '-1d4' }, derive);
    assert.ok('set' in plan);
    assert.equal(plan.set['combat.isDead'], true);
    assert.equal(plan.set['derived.sanity'], 12);
    assert.equal(plan.set['derived.bonusDamage'], '-1d4');
    assert.ok('error' in planStats(character, { currentHP: 11 }, derive));
  });

  it('il valore di una skill si corregge anche sotto la base', () => {
    const next = setSkillValue({ base: 20, occupationBonus: 30, manualPoints: 5 }, 10);
    assert.equal(next.total, 10);
    assert.equal(next.manualPoints, -40);
  });
});
