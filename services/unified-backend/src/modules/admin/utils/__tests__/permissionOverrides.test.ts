import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conflictingOverrides, findUnknownOverrides, findUnknownRoles } from '../permissionOverrides';

const known = new Set(['game:chat:send', 'game:chat:read']);

test('un permesso vero, concesso o negato, è valido', () => {
  assert.deepEqual(findUnknownOverrides(['game:chat:send', '-game:chat:read'], known), []);
});

test('i nomi vecchi del pannello non sono permessi', () => {
  assert.deepEqual(findUnknownOverrides(['chat.send', 'game:chat:send'], known), ['chat.send']);
  assert.deepEqual(findUnknownOverrides(['-chat.send'], known), ['-chat.send']);
});

test('il jolly vale solo dove è ammesso', () => {
  assert.deepEqual(findUnknownOverrides(['game:*'], known, true), []);
  assert.deepEqual(findUnknownOverrides(['game:*'], known, false), ['game:*']);
});

test('un valore che non è un elenco è un errore', () => {
  assert.equal(findUnknownOverrides('game:chat:send', known).length, 1);
  assert.equal(findUnknownOverrides(undefined, known).length, 1);
});

test('i ruoli ammessi sono quelli del modello, non i vecchi nomi', () => {
  assert.deepEqual(findUnknownRoles(['player', 'master', 'moderatore']), []);
  assert.deepEqual(findUnknownRoles(['personaggio', 'amministratore']), ['personaggio', 'amministratore']);
});

test('concesso e negato insieme sono in conflitto', () => {
  assert.deepEqual(conflictingOverrides(['a', '-a', 'b', '-c']), ['a']);
  assert.deepEqual(conflictingOverrides(['a', 'b']), []);
});
