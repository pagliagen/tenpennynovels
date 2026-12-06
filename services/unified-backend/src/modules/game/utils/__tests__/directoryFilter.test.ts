import assert from 'node:assert/strict';
import { test } from 'node:test';

import { directoryConditions, parseInitial, searchTokens } from '../directoryFilter';

test('parseInitial accetta una sola lettera', () => {
  assert.equal(parseInitial('j'), 'J');
  assert.equal(parseInitial(' E '), 'E');
  assert.equal(parseInitial('AB'), null);
  assert.equal(parseInitial('.'), null);
  assert.equal(parseInitial(undefined), null);
  assert.equal(parseInitial(['A']), null);
});

test('la lettera E copre le vocali accentate in maiuscolo e minuscolo', () => {
  const [cond] = directoryConditions({ initial: 'e' }) as [{ name: { $regex: string } }];
  const re = new RegExp(cond.name.$regex);
  for (const name of ['Edward', 'edward', 'Édouard', 'èlise']) assert.ok(re.test(name), name);
  assert.ok(!re.test('Jack'));
});

test('la ricerca lavora per parole su nome, cognome e prestavolto', () => {
  const conditions = directoryConditions({ search: 'jack  daw' });
  assert.equal(conditions.length, 2);
  const [first] = conditions as [{ $or: Array<Record<string, { $regex: string }>> }];
  assert.deepEqual(first.$or.map((c) => Object.keys(c)[0]), ['name', 'surname', 'prestavolto']);
});

test('i caratteri da regex nella ricerca sono neutralizzati', () => {
  const [cond] = directoryConditions({ search: '.*(' }) as [{ $or: Array<{ name: { $regex: string } }> }];
  const regex = new RegExp(cond.$or[0]!.name.$regex, 'i');
  assert.ok(regex.test('a.*(b'));
  assert.ok(!regex.test('abc'));
});

test('senza filtri non ci sono condizioni; troppe parole vengono tagliate', () => {
  assert.deepEqual(directoryConditions({}), []);
  assert.equal(searchTokens('a b c d e f g').length, 5);
});
