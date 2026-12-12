import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calibrateScore, rawThreshold } from '../scoreCalibration';

const E5 = 'intfloat/multilingual-e5-small';

test('il confine misurato (0,825 grezzo) vale 0,27', () => {
  assert.ok(Math.abs(calibrateScore(0.825, E5) - 0.27) < 1e-9);
});

test('soglia e punteggio sono l\'uno l\'inverso dell\'altro', () => {
  for (const calibrated of [0.1, 0.27, 0.3, 0.41, 0.55]) {
    assert.ok(Math.abs(calibrateScore(rawThreshold(calibrated, E5), E5) - calibrated) < 1e-9);
  }
});

test('è monotona e limitata a 0-1', () => {
  assert.equal(calibrateScore(0.2, E5), 0);
  assert.equal(calibrateScore(1, E5), 1);
  assert.ok(calibrateScore(0.85, E5) < calibrateScore(0.9, E5));
});

test('le domande misurate cadono dal lato giusto del confine', () => {
  // Misure del 2026-12-12: «Mondiali 2006» 0,745 (non coperta, la più bassa), «anno» 0,829 (coperta, borderline)
  assert.ok(calibrateScore(0.745, E5) < 0.27);
  assert.ok(calibrateScore(0.829, E5) > 0.27);
});

test('un altro modello non viene toccato', () => {
  assert.equal(calibrateScore(0.42, 'paraphrase-multilingual-MiniLM-L12-v2'), 0.42);
  assert.equal(rawThreshold(0.3, 'paraphrase-multilingual-MiniLM-L12-v2'), 0.3);
});
