import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accrueCredit } from '../weeklyCredit';

const sunday = new Date('2026-12-06T00:00:00Z');
const credit = (currentAvailable: number) => ({ maxWeekly: 100, currentAvailable, nextResetDate: sunday });
const days = (n: number) => new Date(sunday.getTime() + n * 86400000);

test('prima della scadenza non succede nulla', () => {
  assert.equal(accrueCredit(credit(0), days(-1)), null);
});

test('alla scadenza la rendita si somma a quella non spesa', () => {
  const result = accrueCredit(credit(30), days(0))!;
  assert.equal(result.currentAvailable, 130);
  assert.deepEqual(result.nextResetDate, days(7));
});

test('si recuperano le settimane perse, fino a quattro rendite', () => {
  assert.equal(accrueCredit(credit(0), days(15))!.currentAvailable, 300);
  const long = accrueCredit(credit(50), days(365))!;
  assert.equal(long.currentAvailable, 400);
  assert.ok(long.nextResetDate > days(365));
});

test('un saldo oltre il tetto non viene ridotto', () => {
  assert.equal(accrueCredit(credit(900), days(0))!.currentAvailable, 900);
});
