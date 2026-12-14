import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeSlots } from '../occupationSlots';

const opt = (name: string) => ({ skillId: name, name });
const fixed = (name: string) => ({ options: [opt(name)] });
const choice = (...names: string[]) => ({ options: names.map(opt) });

test('solo abilità fisse', () => {
  assert.deepEqual(describeSlots([fixed('Percezione'), fixed('Tempra')]), {
    fixed: ['Percezione', 'Tempra'],
    choices: [],
  });
});

test('una scelta singola', () => {
  assert.deepEqual(describeSlots([choice('Ammaliare', 'Raggirare')]).choices, [
    "Un'abilità a scelta fra: Ammaliare, Raggirare",
  ]);
});

test('slot con le stesse opzioni contati insieme', () => {
  assert.deepEqual(describeSlots([choice('Ammaliare', 'Oratoria'), choice('Oratoria', 'Ammaliare')]).choices, [
    'Due abilità a scelta fra: Ammaliare, Oratoria',
  ]);
});

test('opzioni diverse restano separate', () => {
  assert.equal(describeSlots([choice('Danza', 'Musica'), choice('Ammaliare', 'Oratoria')]).choices.length, 2);
});

test('sottogruppi senza elenco', () => {
  const academic = { group: 'accademiche' as const, options: [opt('Storia')] };
  const craft = { group: 'arti_mestieri' as const, options: [opt('Cucito')] };
  assert.deepEqual(describeSlots([academic, academic, craft]).choices, [
    'Due abilità accademiche a scelta',
    "Un'abilità di arti e mestieri a scelta",
  ]);
});
