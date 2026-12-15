import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assignSlots,
  recalculateOccupationSkills,
  resolveSlots,
  sanitizeSlotChoices,
  SlotSkill,
} from '../utils/occupationSlots';

const id = (n: number) => String(n).padStart(24, '0');
const skill = (n: number, name: string, category: string, extra: Partial<SlotSkill> = {}): SlotSkill => ({
  _id: id(n),
  name,
  category,
  baseValue: 10,
  ...extra,
});

const ammaliare = skill(1, 'Ammaliare', 'social');
const persuadere = skill(2, 'Persuadere', 'social');
const storia = skill(3, 'Storia', 'knowledge');
const lingua = skill(4, 'Lingua straniera', 'knowledge', { isPlaceholder: true, baseValue: 1 });
const madre = skill(5, 'Lingua Madre', 'knowledge', { baseValue: 'FORMULA:EDU' });
const occultismo = skill(6, 'Occultismo', 'knowledge', { lockedForPlayer: true });
const fotografia = skill(7, 'Fotografia', 'arts_crafts');
const danza = skill(8, 'Danza', 'arts_crafts');
const catalog = [ammaliare, persuadere, storia, lingua, madre, occultismo, fotografia, danza];

const names = (skills: Array<SlotSkill | null>) => skills.map((s) => s?.name ?? null);

test('i sottogruppi escono dalle category, senza Lingua Madre né abilità bloccate', () => {
  const [accademiche, arti] = resolveSlots([{ group: 'accademiche' }, { group: 'arti_mestieri' }], catalog);
  assert.deepEqual(accademiche!.options.map((s) => s.name), ['Lingua straniera', 'Storia']);
  assert.deepEqual(arti!.options.map((s) => s.name), ['Danza', 'Fotografia']);
});

test('due slot con le stesse opzioni vogliono due abilità diverse', () => {
  const slots = resolveSlots([{ options: [id(1), id(2)] }, { options: [id(1), id(2)] }], catalog);
  const same = assignSlots(slots, { '0': id(1), '1': id(1) });
  assert.deepEqual(same.problems, [{ slotIndex: 1, problem: 'duplicate' }]);
  const distinct = assignSlots(slots, { '0': id(1), '1': id(2) });
  assert.deepEqual(distinct.problems, []);
  assert.deepEqual(names(distinct.assigned), ['Ammaliare', 'Persuadere']);
});

test('uno slot fisso prenota la sua abilità anche se viene dopo la scelta', () => {
  const slots = resolveSlots([{ group: 'accademiche' }, { options: [id(3)] }], catalog);
  assert.deepEqual(assignSlots(slots, { '0': id(3) }).problems, [{ slotIndex: 0, problem: 'duplicate' }]);
});

test('scelta mancante o fuori elenco', () => {
  const slots = resolveSlots([{ options: [id(1), id(2)] }, { group: 'accademiche' }], catalog);
  assert.deepEqual(assignSlots(slots, new Map([['1', id(6)]])).problems, [
    { slotIndex: 0, problem: 'missing' },
    { slotIndex: 1, problem: 'invalid' },
  ]);
});

test('le scelte malformate vengono scartate', () => {
  assert.deepEqual(sanitizeSlotChoices({ '0': id(1), x: id(2), '1': 'abc', '2': { $ne: 1 } }), { '0': id(1) });
  assert.deepEqual(sanitizeSlotChoices(['a']), {});
});

const recalculate = (over: Partial<Parameters<typeof recalculateOccupationSkills>[0]> = {}) =>
  recalculateOccupationSkills({
    skills: {},
    dynamicSkills: [],
    catalog,
    assigned: [ammaliare],
    bonuses: new Map([[id(3), 30]]),
    requiredMinimum: 30,
    resolveBase: (value) => (typeof value === 'number' ? value : 0),
    ...over,
  });

test('i punti inventati dal client vengono azzerati, i manuali restano', () => {
  const { skills } = recalculate({
    skills: {
      [id(2)]: { base: 60, requiredBonus: 20, occupationBonus: 30, manualPoints: 5, total: 115 },
      [id(1)]: { base: 10, requiredBonus: 0, occupationBonus: 30, manualPoints: -4, total: 36 },
    },
  });
  assert.deepEqual(skills[id(2)], { base: 10, requiredBonus: 0, manualPoints: 5, occupationBonus: 0, total: 15 });
  assert.deepEqual(skills[id(1)], { base: 10, requiredBonus: 20, manualPoints: 0, occupationBonus: 0, total: 30 });
  // abilità bonus non inviata: creata comunque
  assert.deepEqual(skills[id(3)], { base: 10, requiredBonus: 0, manualPoints: 0, occupationBonus: 30, total: 40 });
});

test('solo la specializzazione principale di un requisito riceve il minimo', () => {
  const entry = (skillName: string) => ({
    skillName,
    basedOnTemplate: 'Lingua straniera',
    isPrimary: true,
    value: 80,
    requiredBonus: 70,
    manualPoints: 0,
  });
  const { dynamicSkills } = recalculate({ assigned: [lingua], dynamicSkills: [entry('A'), entry('B')] });
  assert.deepEqual(dynamicSkills.map((d) => [d.isPrimary, d.requiredBonus, d.value]), [
    [true, 29, 30],
    [false, 0, 1],
  ]);
});
