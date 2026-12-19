import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDistrictNames } from '../hierarchyRules';

const nodes = [
  { _id: 'r', name: 'London', locationLevel: 'root' },
  { _id: 'd', name: 'East End', locationLevel: 'district', parentLocation: 'r' },
  { _id: 'q', name: 'Whitechapel', locationLevel: 'quartiere', parentLocation: 'd' },
  { _id: 'l', name: 'Pub', locationLevel: 'location', parentLocation: 'q' },
  { _id: 'l2', name: 'Molo', locationLevel: 'location', parentLocation: 'd' },
  { _id: 'o', name: 'Orfana', locationLevel: 'location' },
];

test('root e distretti non hanno distretto', () => {
  const m = computeDistrictNames(nodes);
  assert.equal(m.get('r'), '');
  assert.equal(m.get('d'), '');
});

test('quartieri e location portano il nome del distretto antenato', () => {
  const m = computeDistrictNames(nodes);
  assert.equal(m.get('q'), 'East End');
  assert.equal(m.get('l'), 'East End');
  assert.equal(m.get('l2'), 'East End');
});

test('senza antenato distretto resta vuoto', () => {
  assert.equal(computeDistrictNames(nodes).get('o'), '');
});
