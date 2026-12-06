import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lieDetection } from '../lieDetection';

test('conta la differenza fra i gradi', () => {
  assert.equal(lieDetection('normal', 'hard', false), 'suspicion');
  assert.equal(lieDetection('hard', 'hard', false), 'suspicion');
  assert.equal(lieDetection('failure', 'normal', false), 'suspicion');
  assert.equal(lieDetection('failure', 'hard', false), 'certainty');
  assert.equal(lieDetection('normal', 'extreme', false), 'certainty');
  assert.equal(lieDetection('extreme', 'critical', false), 'certainty');
});

test('bugia riuscita o difesa fallita: il bersaglio non percepisce nulla', () => {
  assert.equal(lieDetection('hard', 'normal', true), 'none');
  assert.equal(lieDetection('failure', 'failure', false), 'none');
});
