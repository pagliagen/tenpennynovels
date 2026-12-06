import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDamage, attackProfile, calculateDamage, parseDamageBonus, parseDamageFormula } from '../damageCalculator';
import { compareSuccessDegrees } from '../successDegrees';

/** Ogni dado fa il massimo: il risultato dipende solo dalla formula */
const max = (sides: number) => sides;

test('il bonus al danno si applica con "bd" come lo scrivono gli oggetti', () => {
  assert.equal(calculateDamage('1d6+bd', '+1d4', 'normal', { roll: max }).total, 10);
  assert.equal(calculateDamage('1d4+2+db', '-2', 'normal', { roll: max }).total, 4);
  assert.equal(calculateDamage('1d8', '+1d6', 'normal', { roll: max }).total, 8);
});

test('formule con più dadi e costanti si leggono per intero', () => {
  assert.equal(calculateDamage('1d8+1d6+3', '0', 'normal', { roll: max }).total, 17);
  assert.equal(calculateDamage('1d3+1+bd', '0', 'normal', { roll: max }).total, 4);
});

test('arco: metà del bonus anche se la formula non lo nomina', () => {
  const result = calculateDamage('1d6', '+1d6', 'normal', { roll: max, applyBonusDamage: true, halfBonusDamage: true });
  assert.equal(result.total, 9);
});

test('estremo e critico tirano di nuovo i soli dadi dell\'arma', () => {
  assert.equal(calculateDamage('1d6+2+bd', '+1d4', 'extreme', { roll: max }).total, 18);
});

test('il danno non è mai negativo', () => {
  assert.equal(calculateDamage('1d3+bd', '-2', 'normal', { roll: () => 1 }).total, 0);
});

test('formule illeggibili vengono rifiutate', () => {
  for (const formula of ['', 'abc', '1d6 bd', '1d6+xx', '1d']) {
    assert.throws(() => parseDamageFormula(formula), undefined, formula);
  }
  assert.equal(parseDamageBonus('0'), 0);
});

test('mani nude: 2 + bonus, anche con un\'arma di un\'altra abilità in mano', () => {
  const revolver = { name: 'Revolver', skill: 'Armi da fuoco', damageFormula: '1d10', applyBonusDamage: false, halfBonusDamage: false };
  assert.equal(attackProfile([revolver], 'Corpo a corpo', 2).damageFormula, '2+bd');
  assert.equal(attackProfile([revolver], 'Armi da fuoco', 2).name, 'Revolver');
});

test('nei confronti i PV si fermano a 0 e chi è sotto zero non risale', () => {
  assert.deepEqual(applyDamage(5, 30), { newHP: 0, isDead: false, isIncapacitated: true });
  assert.deepEqual(applyDamage(-1, 3), { newHP: -1, isDead: false, isIncapacitated: true });
  assert.deepEqual(applyDamage(-2, 0), { newHP: -2, isDead: true, isIncapacitated: false });
});

test('se falliscono entrambi nessuno vince', () => {
  assert.equal(compareSuccessDegrees('failure', 'failure', 40, 90), 0);
  assert.equal(compareSuccessDegrees('failure', 'fumble', 90, 100), 0);
  assert.equal(compareSuccessDegrees('normal', 'fumble', 30, 100), 1);
  assert.equal(compareSuccessDegrees('normal', 'normal', 20, 30), 1);
});
