import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combatOutcome, defenseOptions } from '../defenseOptions';

const skills = (...args: Parameters<typeof defenseOptions>) => defenseOptions(...args).map((o) => o.skillName);

test('difese ammesse per tipo di attacco', () => {
  assert.deepEqual(skills('combat_unarmed', ['Armi da taglio']), ['Schivare', 'Corpo a corpo']);
  assert.deepEqual(skills('combat_melee', []), ['Schivare', 'Corpo a corpo']);
  assert.deepEqual(skills('combat_melee', ['Armi da taglio', 'Armi da fuoco']), ['Schivare', 'Armi da taglio', 'Corpo a corpo']);
  assert.deepEqual(skills('combat_ranged', ['Armi da fuoco', 'Armi da taglio']), ['Schivare', 'Corpo a corpo']);
});

test('il disarmo riesce solo con un grado superiore', () => {
  assert.equal(combatOutcome('normal', 'normal', 60, 10, 'strict_higher'), 'hit');
  assert.equal(combatOutcome('normal', 'hard', 10, 20, 'strict_higher'), 'disarm');
  assert.equal(combatOutcome('failure', 'failure', 80, 70, 'strict_higher'), 'miss');
});

test('parata e schivata seguono il confronto normale', () => {
  assert.equal(combatOutcome('normal', 'normal', 10, 20), 'hit');
  assert.equal(combatOutcome('normal', 'normal', 20, 10), 'miss');
  assert.equal(combatOutcome('failure', 'fumble', 80, 100), 'miss');
});
