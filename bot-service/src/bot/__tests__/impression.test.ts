import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Llm } from '../../shared/ollama';
import { ImpressionCache, matchImpressions } from '../psyche/impression';
import { resolveStance } from '../psyche/stance';
import { testBot } from './fixtures';
import type { Appearance } from '../psyche/types';

const cats = [{ index: 0, text: 'sembra un agente di polizia' }, { index: 2, text: 'ha l\'aria di un marinaio' }];
const cop: Appearance = { gender: 'male', apparentAge: 41, physicalDescription: 'Indossa una divisa blu con i bottoni di ottone.' };

function llmReturning(raw: unknown) {
  const calls = { n: 0 };
  const llm: Llm = {
    generate: async () => '',
    generateJson: async () => { calls.n++; if (raw instanceof Error) throw raw; return raw; },
  };
  return { llm, calls };
}

test('una categoria vale se il modello cita una frase che c\'è davvero (anche con maiuscole e punteggiatura diverse)', async () => {
  const { llm } = llmReturning({ matches: [{ category: 0, evidence: 'indossa una DIVISA blu con i bottoni di ottone' }] });
  const r = await matchImpressions(llm, cop, cats);
  assert.deepEqual(r?.map((m) => [m.index, m.text]), [[0, 'sembra un agente di polizia']]);
});

test('citazione inventata, troppo corta o categoria inesistente: scartate (il rischio è il falso positivo)', async () => {
  const { llm } = llmReturning({ matches: [
    { category: 0, evidence: 'porta un distintivo' },
    { category: 2, evidence: 'blu' },
    { category: 7, evidence: 'Indossa una divisa blu' },
    { category: 'x', evidence: 'Indossa una divisa blu' },
    null,
  ] });
  assert.deepEqual(await matchImpressions(llm, cop, cats), []);
});

test('niente da guardare o niente categorie: nessuna chiamata al modello', async () => {
  const { llm, calls } = llmReturning({ matches: [] });
  assert.deepEqual(await matchImpressions(llm, {}, cats), []);
  assert.deepEqual(await matchImpressions(llm, cop, []), []);
  assert.equal(calls.n, 0);
});

test('modello in errore o risposta senza forma: null (nessuna categoria, mai un errore al giocatore)', async () => {
  assert.equal(await matchImpressions(llmReturning(new Error('giù')).llm, cop, cats), null);
  assert.deepEqual(await matchImpressions(llmReturning({ altro: 1 }).llm, cop, cats), []);
});

test('la cache: una chiamata per aspetto e categorie; un cambio di scheda o di aspetto la rifà; i fallimenti non si ricordano', async () => {
  const cache = new ImpressionCache();
  const { llm, calls } = llmReturning({ matches: [{ category: 0, evidence: 'divisa blu' }] });
  const first = await cache.resolve(llm, cop, cats);
  const second = await cache.resolve(llm, cop, cats);
  assert.equal(calls.n, 1);
  assert.equal(first?.cached, false);
  assert.equal(second?.cached, true);
  assert.equal(second?.matches.length, 1);
  await cache.resolve(llm, { ...cop, physicalDescription: 'Una divisa blu.' }, cats);
  await cache.resolve(llm, cop, [cats[0]!]);
  assert.equal(calls.n, 3);

  const broken = llmReturning(new Error('giù'));
  assert.equal(await cache.resolve(broken.llm, { gender: 'female', physicalDescription: 'Una divisa verde.' }, cats), null);
  await cache.resolve(broken.llm, { gender: 'female', physicalDescription: 'Una divisa verde.' }, cats);
  assert.equal(broken.calls.n, 2, 'dopo un errore si riprova');
});

test('categoria a parole + genere: servono entrambi', () => {
  const bot = testBot({ attitudes: [{ match: { appearsLike: 'sembra un agente di polizia', gender: 'female' }, suspicionShift: 20 }] });
  assert.equal(resolveStance(bot, 'x', { gender: 'male' }, new Set([0])).shift.suspicion, 0);
  assert.equal(resolveStance(bot, 'x', { gender: 'female' }, new Set()).shift.suspicion, 0);
  assert.equal(resolveStance(bot, 'x', { gender: 'female' }, new Set([0])).shift.suspicion, 20);
});
