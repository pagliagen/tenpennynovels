import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canManageAccess, isSelf, parseFutureDate, touchesAdminAccess } from '../userActionRules';

test('il gestore gestisce gli accessi, un master senza permesso no', () => {
  assert.equal(canManageAccess({ isGestore: true }), true);
  assert.equal(canManageAccess({ gameplayRoles: ['master'], adminPermissions: [] }), false);
  assert.equal(canManageAccess({ adminPermissions: ['manager.manage_user_permissions'] }), true);
  assert.equal(canManageAccess(undefined), false);
});

test('auto-azioni riconosciute solo con id uguali e presenti', () => {
  assert.equal(isSelf('a', 'a'), true);
  assert.equal(isSelf('a', 'b'), false);
  assert.equal(isSelf(undefined, 'b'), false);
});

test('un ban temporaneo deve finire nel futuro', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  assert.ok(parseFutureDate('2026-12-20T12:00:00Z', now));
  assert.equal(parseFutureDate('2026-12-18T12:00:00Z', now), null);
  assert.equal(parseFutureDate('non una data', now), null);
  assert.equal(parseFutureDate(undefined, now), null);
});

test('rileva le modifiche a accesso e ruoli', () => {
  assert.equal(touchesAdminAccess({ displayName: 'x' }), false);
  assert.equal(touchesAdminAccess({ canAccessAdminPanel: false }), true);
  assert.equal(touchesAdminAccess({ userRoles: ['user'] }), true);
});
