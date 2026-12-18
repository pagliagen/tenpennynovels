import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isActive, statusOf } from '../newspaperWindow';

const t = (iso: string): Date => new Date(iso);
const now = t('2026-12-18T12:00:00Z');

test('inizio incluso, fine esclusa', () => {
  assert.equal(statusOf({ startsAt: now, endsAt: t('2026-12-19T00:00:00Z') }, now), 'active');
  assert.equal(statusOf({ startsAt: t('2026-12-17T00:00:00Z'), endsAt: now }, now), 'expired');
});

test('programmata, attiva, scaduta', () => {
  assert.equal(statusOf({ startsAt: t('2026-12-19T00:00:00Z'), endsAt: null }, now), 'scheduled');
  assert.equal(statusOf({ startsAt: t('2026-12-01T00:00:00Z'), endsAt: t('2026-12-30T00:00:00Z') }, now), 'active');
  assert.equal(statusOf({ startsAt: t('2026-11-01T00:00:00Z'), endsAt: t('2026-11-02T00:00:00Z') }, now), 'expired');
});

test('senza fine non scade mai', () => {
  assert.equal(isActive({ startsAt: t('2020-01-01T00:00:00Z'), endsAt: null }, now), true);
  assert.equal(isActive({ startsAt: t('2020-01-01T00:00:00Z') }, now), true);
});
