import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildChatBulkDeleteFilter as build } from '../chatBulkDeleteFilter';

const id = '6a7cfaef983f8c762f6da0fa';

test('gli operatori di Mongo nel body vengono rifiutati, non ignorati', () => {
  for (const key of ['locationId', 'characterId', 'actionType', 'startDate', 'endDate']) {
    assert.equal(build({ locationId: id, [key]: { $ne: null } }), null, key);
  }
});

test('valori non validi rifiutati', () => {
  assert.equal(build({ locationId: 'abc' }), null);
  assert.equal(build({ startDate: 'ieri' }), null);
});

test('filtro valido', () => {
  assert.deepEqual(build({ locationId: id, actionType: 'ooc', startDate: '2026-01-01', reason: 'x' }), {
    locationId: id,
    actionType: 'ooc',
    timestamp: { $gte: new Date('2026-01-01') },
  });
  assert.deepEqual(build({}), {});
});
