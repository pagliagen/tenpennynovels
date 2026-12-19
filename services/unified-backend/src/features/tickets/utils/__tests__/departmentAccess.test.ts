import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessDepartment, accessibleDepartments } from '../departmentAccess';

test('senza ruoli non si accede a nessun reparto (fail-closed)', () => {
  assert.equal(canAccessDepartment({}, 'general'), false);
  assert.equal(canAccessDepartment(undefined, 'general'), false);
});
test('il master non vede il reparto tecnico', () => {
  assert.equal(canAccessDepartment({ characterRoles: ['master'] }, 'technical'), false);
  assert.equal(canAccessDepartment({ characterRoles: ['master'] }, 'master'), true);
});
test('amministratore e gestore vedono tutto', () => {
  assert.equal(canAccessDepartment({ characterRoles: ['amministratore'] }, 'technical'), true);
  assert.deepEqual(accessibleDepartments({ isGestore: true }).length, 5);
});
test('reparto sconosciuto: negato', () => {
  assert.equal(canAccessDepartment({ isGestore: false, characterRoles: ['amministratore'] }, 'boh'), false);
});
