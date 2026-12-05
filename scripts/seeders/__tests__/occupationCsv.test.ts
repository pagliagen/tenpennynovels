import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';
import { readOccupationCsv, validateOccupations } from '../utils/occupationCsv';

const skillNames = (parse(readFileSync('data/skills.csv', 'utf-8'), {
  columns: true,
  delimiter: ';',
  trim: true,
  skip_empty_lines: true,
}) as Array<{ name: string }>).map((s) => s.name);

const occupations = readOccupationCsv('data/occupations.csv');

test('57 occupazioni, 6 requisiti ciascuna, tutte le abilità esistono', () => {
  assert.equal(occupations.length, 57);
  assert.deepEqual(validateOccupations(occupations, skillNames), []);
});

test('ogni bonus vale 30', () => {
  for (const occ of occupations) assert.ok(occ.bonuses.every((b) => b.value === 30), occ.name);
});

test('scelte fra elenco e sottogruppi', () => {
  const find = (name: string) => occupations.find((o) => o.name === name)!;
  assert.deepEqual(find('Becchino').slots[2], { skillNames: ['Biologia', 'Chimica'] });
  assert.deepEqual(find('Dilettante').slots[1], { group: 'arti_mestieri', skillNames: [] });
  assert.equal(find('Studente').slots.filter((s) => s.group === 'accademiche').length, 2);
});

test('un nome sbagliato o un requisito mancante bloccano il seed', () => {
  const broken = { ...occupations[0]!, slots: [{ skillNames: ['Inesistente'] }] };
  const errors = validateOccupations([broken], skillNames);
  assert.equal(errors.length, 2);
});
