import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateChildrenLevels, validateParentLevel, wouldCreateCycle } from '../hierarchyRules';

test('il padre ha un livello più alto del figlio', () => {
  assert.equal(validateParentLevel('district', 'root'), null);
  assert.equal(validateParentLevel('location', 'district'), null); // già nei dati: salto di un livello
  assert.equal(validateParentLevel('location', 'quartiere'), null);
  assert.match(validateParentLevel('district', 'location') ?? '', /non può stare dentro/);
  assert.match(validateParentLevel('quartiere', 'quartiere') ?? '', /non può stare dentro/);
});

test('una root non ha padre', () => {
  assert.equal(validateParentLevel('root', null), null);
  assert.match(validateParentLevel('root', 'root') ?? '', /root/);
});

test('cambiando livello i figli devono restare sotto', () => {
  assert.equal(validateChildrenLevels('district', ['quartiere', 'location']), null);
  assert.match(validateChildrenLevels('location', ['location']) ?? '', /sotto-location/);
  assert.match(validateChildrenLevels('quartiere', ['district']) ?? '', /distretto/);
});

test('rileva i cicli', () => {
  const parentOf = new Map<string, string | null>([['a', null], ['b', 'a'], ['c', 'b']]);
  assert.equal(wouldCreateCycle('a', 'c', parentOf), true);   // a sotto un suo discendente
  assert.equal(wouldCreateCycle('a', 'a', parentOf), true);
  assert.equal(wouldCreateCycle('c', 'a', parentOf), false);
  assert.equal(wouldCreateCycle('c', null, parentOf), false);
});
