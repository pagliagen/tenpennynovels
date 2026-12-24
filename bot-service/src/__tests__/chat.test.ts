import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botInputSchema, toConfig } from '../chat/bots';
import { settingsInputSchema, DEFAULT_SETTINGS } from '../chat/settings';
import { BOT_TEMPLATE } from '../chat/template';
import { AGENTS } from '../bot/agents';
import { DEFAULT_PIPELINE } from '../bot/responder';
import type { BotDoc } from '../chat/types';

const valid = { ...BOT_TEMPLATE, locationId: 'loc1' };

test('la scheda di partenza del sito è valida (con un luogo scelto)', () => {
  assert.equal(botInputSchema.safeParse(valid).success, true);
});

test('senza luogo, persona troppo corta o numeri fuori scala la scheda è rifiutata, con il campo giusto', () => {
  const issues = (x: unknown) => {
    const r = botInputSchema.safeParse(x);
    return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
  };
  assert.deepEqual(issues({ ...valid, locationId: '' }), ['locationId']);
  assert.deepEqual(issues({ ...valid, persona: 'troppo corta' }), ['persona']);
  assert.deepEqual(issues({ ...valid, psyche: { ...valid.psyche, ocean: { ...valid.psyche.ocean, N: 140 } } }), ['psyche.ocean.N']);
  assert.deepEqual(issues({ ...valid, psyche: { ...valid.psyche, enneagram: { ...valid.psyche.enneagram, type: 12 } } }), ['psyche.enneagram.type']);
  assert.deepEqual(issues({ ...valid, temperature: 5 }), ['temperature']);
  assert.deepEqual(issues({ ...valid, name: '' }), ['name']);
});

test('l\'id del bot lo dà il servizio: uno inviato dal sito non conta', () => {
  const r = botInputSchema.parse({ ...valid, characterId: 'forzato' });
  assert.equal('characterId' in r, false);
});

test('dal documento salvato alla scheda: l\'id del documento è l\'id del bot', () => {
  const doc = { ...botInputSchema.parse(valid), _id: 'abc', characterId: 'abc', createdAt: new Date(), updatedAt: new Date() } as BotDoc;
  const cfg = toConfig(doc);
  assert.equal(cfg.characterId, 'abc');
  assert.equal(cfg.locationId, 'loc1');
  assert.equal('createdAt' in cfg, false);
});

test('impostazioni: il modello può essere null (quello del .env); il critico si può accendere ma i limiti restano', () => {
  const ok = { model: null, pipeline: { ...DEFAULT_PIPELINE, impression: false }, weatherEnabled: true };
  assert.equal(settingsInputSchema.safeParse(ok).success, true);
  assert.equal(settingsInputSchema.safeParse({ ...ok, model: '   ' }).success, false);
  assert.equal(settingsInputSchema.safeParse({ ...ok, pipeline: { ...DEFAULT_PIPELINE, maxRewrites: 99 } }).success, false);
  assert.equal(settingsInputSchema.safeParse({ ...ok, weatherEnabled: 'sì' }).success, false);
  assert.deepEqual(DEFAULT_SETTINGS.pipeline, DEFAULT_PIPELINE);
});

test('agenti: ogni passo ha un compito e i passi che si spengono corrispondono a opzioni vere', () => {
  const ids = new Set(AGENTS.map((a) => a.id));
  assert.equal(ids.size, AGENTS.length, 'id unici');
  for (const a of AGENTS) {
    assert.ok(a.purpose.length > 20, a.id);
    if (a.switch) assert.ok(a.switch in DEFAULT_PIPELINE, `${a.id}: opzione ${a.switch} inesistente`);
  }
  for (const needed of ['read', 'appraisal', 'draft', 'judge', 'summary', 'memories', 'knowledge']) assert.ok(ids.has(needed), needed);
});
