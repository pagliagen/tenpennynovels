import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testBot } from './fixtures';
import { respond } from '../responder';
import { MemoryStore } from '../psyche/store';
import type { Llm } from '../../shared/ollama';
import type { HistoryLine } from '../prompt';
import type { World } from '../../world/world';
import type { BotKnowledge } from '../knowledge';

// Le risposte del modello finto sono corte: qui la misura è permissiva, la si prova a parte.
const bot = { ...testBot(), minChars: 1 };
const now = new Date('2026-12-19T18:00:00Z');
const player = (content: string, position?: string): HistoryLine => ({ characterId: 'p1', characterName: 'John', content, ...(position ? { position } : {}) });

/** Un LLM finto che risponde per tipo di chiamata (lo schema dice quale step è) e conta le chiamate. */
function fakeLlm(over: { appraisal?: unknown; text?: string; impression?: unknown; judge?: unknown; reading?: unknown } = {}) {
  const calls = { json: 0, text: 0, schemas: [] as string[] };
  const llm: Llm = {
    generate: async () => { calls.text++; return over.text ?? '*Alza lo sguardo.* Buonasera, straniero.'; },
    generateJson: async (_m, schema) => {
      calls.json++;
      const required = ((schema as { required?: string[] }).required ?? []).join(',');
      calls.schemas.push(required);
      if (required.includes('matches')) return over.impression ?? { matches: [] };
      if (required.includes('events')) return over.appraisal ?? { events: [{ type: 'ordinario', intensity: 1 }], introducedName: null, facts: [], infoRequest: { tags: [], placeName: null, needsLore: false } };
      if (required === 'sentences') return over.judge ?? { sentences: [] };
      if (required.includes('items')) return over.reading ?? { items: [], touches: [] };
      if (required.includes('promises')) return { promises: [] };
      if (required.includes('summary')) return { summary: 'Un avventore di passaggio.' };
      return { reaction: 'saluta', points: ['saluta'], tone: 'secco' };
    },
  };
  return { llm, calls };
}

function fakeWorld(knowledge: BotKnowledge | null = null, env = null as Awaited<ReturnType<World['getEnvironment']>>, appearance: Awaited<ReturnType<World['getAppearance']>> = null) {
  const asked: unknown[] = [];
  const world: World = {
    getAppearance: async () => appearance,
    getEnvironment: async () => env,
    getLocationTags: async () => [{ tag: 'alloggio', label: 'Alloggio', hint: 'dove dormire' }],
    getKnowledge: async (p) => { asked.push(p); return knowledge; },
  };
  return { world, asked };
}

test('una battuta: lettura, bozza, giudizio; porta con sé il debug completo', async () => {
  const { llm } = fakeLlm();
  const result = await respond(bot, [player('Buonasera')], { llm, store: new MemoryStore(), world: fakeWorld().world, now: () => now });
  assert.ok(result);
  assert.equal(result.content, '*Alza lo sguardo.* Buonasera, straniero.');
  const steps = result.debug.steps.map((s) => s.step);
  assert.deepEqual(steps, ['read', 'appraisal', 'draft', 'judge', 'summary', 'memories'], 'lettura, valutazione, bozza, giudizio, poi memoria; nessuna ricerca nel mondo');
  assert.deepEqual(result.debug.appraisal?.events, [{ type: 'ordinario', intensity: 1 }]);
  assert.ok(result.debug.psyche.length > 0, 'le righe di prompt su psiche e rapporto sono visibili');
  assert.equal(result.debug.relation?.interactions, 1, 'lo scambio è stato contato');
  assert.equal(result.debug.relation?.playerId, 'p1');
});

test('niente a cui rispondere: storia vuota o ultima battuta già del bot = nessuna chiamata al modello', async () => {
  const { llm, calls } = fakeLlm();
  const deps = { llm, store: new MemoryStore(), world: fakeWorld().world, now: () => now };
  assert.equal(await respond(bot, [], deps), null);
  assert.equal(await respond(bot, [player('Ciao'), { characterId: bot.characterId, characterName: bot.name, content: 'Salve' }], deps), null);
  assert.equal(calls.json + calls.text, 0);
});

test('un insulto cambia l\'umore PRIMA della risposta e il rapporto lo ricorda', async () => {
  const { llm } = fakeLlm({ appraisal: { events: [{ type: 'insulto', intensity: 3 }], introducedName: null, facts: [], infoRequest: { tags: [], placeName: null, needsLore: false } } });
  const r = await respond(bot, [player('Sei un truffatore!')], { llm, store: new MemoryStore(), world: fakeWorld().world, now: () => now });
  assert.ok(r);
  assert.ok(r.debug.moodAfter.p < r.debug.moodBefore.p, 'il piacere scende');
  assert.ok(r.debug.relation!.trust < 50 || r.debug.relation!.suspicion > 30, 'la fiducia cala o il sospetto sale');
});

test('un nome detto dall\'altro vale solo se è davvero nel suo testo', async () => {
  const mk = (name: string) => fakeLlm({ appraisal: { events: [], introducedName: name, facts: [], infoRequest: { tags: [], placeName: null, needsLore: false } } });
  const real = await respond(bot, [player('Mi chiamo Jack Lowry, buonasera')], { llm: mk('Jack Lowry').llm, store: new MemoryStore(), world: fakeWorld().world, now: () => now });
  assert.equal(real!.debug.relation!.knownName, 'Jack Lowry');
  const invented = await respond(bot, [player('Buonasera')], { llm: mk('Jack Lowry').llm, store: new MemoryStore(), world: fakeWorld().world, now: () => now });
  assert.equal(invented!.debug.relation!.knownName ?? null, null, 'il modello non può inventare un nome');
});

test('una richiesta di luoghi interroga il mondo, con il luogo del bot e i suoi distretti noti', async () => {
  const { llm } = fakeLlm({ appraisal: { events: [{ type: 'ordinario', intensity: 1 }], introducedName: null, facts: [], infoRequest: { tags: ['alloggio'], placeName: null, needsLore: false } } });
  const knowledge: BotKnowledge = { places: [{ name: 'Mayflower Inn', district: 'East End', quartiere: 'Stepney', description: 'Pensione.', tags: ['alloggio'], proximity: 'here', isCurrent: false }], lore: { covered: false, passages: [] } };
  const { world, asked } = fakeWorld(knowledge);
  const r = await respond(testBot({ knows: ['Soho'] }), [player('Dove posso dormire?')], { llm, store: new MemoryStore(), world, now: () => now });
  assert.deepEqual(asked, [{ tags: ['alloggio'], fromLocationId: 'loc1', knownDistricts: ['Soho'] }]);
  assert.ok(r!.debug.knowledge.some((l) => l.includes('Mayflower Inn')), 'il luogo è nel prompt');
  assert.ok(r!.debug.knowledge.some((l) => /SOLO i luoghi elencati/.test(l)), 'e il divieto di inventarne altri');
});

test('senza richiesta il mondo non viene interrogato (e il meteo non entra nel prompt)', async () => {
  const { world, asked } = fakeWorld(null, { condition: 'rain', description: 'piove', feel: 'fa freddo', words: ['piove'] });
  const r = await respond(bot, [player('Buonasera')], { llm: fakeLlm().llm, store: new MemoryStore(), world, now: () => now });
  assert.deepEqual(asked, []);
  assert.deepEqual(r!.debug.weather, [], 'nessuno ne ha parlato: non si cita');
  const asks = await respond(bot, [player('Che tempo fa fuori?')], { llm: fakeLlm().llm, store: new MemoryStore(), world, now: () => now });
  assert.ok(asks!.debug.weather.join(' ').includes('piove'), 'se lo chiedono, sì');
});

test('la conoscenza non disponibile: il bot ammette di non ricordare, non si ferma', async () => {
  const { llm } = fakeLlm({ appraisal: { events: [], introducedName: null, facts: [], infoRequest: { tags: ['alloggio'], placeName: null, needsLore: false } } });
  const r = await respond(bot, [player('Dove dormo?')], { llm, store: new MemoryStore(), world: fakeWorld(null).world, now: () => now });
  assert.ok(r);
  assert.match(r.debug.knowledge.join(' '), /Non riesci a ricordare/);
});

test('se la valutazione fallisce la risposta parte lo stesso', async () => {
  const { llm } = fakeLlm();
  const broken: Llm = { ...llm, generateJson: async (m, s, o) => { if (JSON.stringify(s).includes('events')) throw new Error('JSON rotto'); return llm.generateJson(m, s, o); } };
  const r = await respond(bot, [player('Buonasera')], { llm: broken, store: new MemoryStore(), world: fakeWorld().world, now: () => now });
  assert.ok(r);
  assert.equal(r.debug.appraisal, null);
});

test('lo stato resta fra un turno e l\'altro: la seconda volta è «già incontrato»', async () => {
  const store = new MemoryStore();
  const deps = { llm: fakeLlm().llm, store, world: fakeWorld().world, now: () => now };
  await respond(bot, [player('Buonasera')], deps);
  const second = await respond(bot, [player('Buonasera'), { characterId: bot.characterId, characterName: bot.name, content: 'Salve.' }, player('Sono tornato')], deps);
  assert.equal(second!.debug.relation!.interactions, 2);
});

test('traccia: la ricerca nel mondo compare solo se avvenuta; il riassunto a ogni scambio', async () => {
  const ask = { events: [], introducedName: null, facts: [], infoRequest: { tags: ['alloggio'], placeName: null, needsLore: false } };
  const withKnowledge = await respond(bot, [player('Dove dormo?')], { llm: fakeLlm({ appraisal: ask }).llm, store: new MemoryStore(), world: fakeWorld({ places: [], lore: { covered: false, passages: [] } }).world, now: () => now });
  assert.ok(withKnowledge!.debug.steps.some((s) => s.step === 'knowledge'));

  const store = new MemoryStore();
  const deps = { llm: fakeLlm().llm, store, world: fakeWorld().world, now: () => now };
  const seen: string[][] = [];
  const own = { characterId: bot.characterId, characterName: bot.name, content: 'Salve.' };
  for (let i = 1; i <= 3; i++) seen.push((await respond(bot, [player('Ciao'), own, player(`Sono io, volta ${i}`)], deps))!.debug.steps.map((s) => s.step));
  assert.deepEqual(seen.map((s) => s.includes('summary')), [true, true, true], 'chi se ne va non perde l\'ultimo scambio');
});

test('aspetto riconosciuto dal modello: sposta il rapporto, si vede nelle tracce e la seconda battuta usa la cache', async () => {
  const withAttitude = { ...bot, attitudes: [{ match: { appearsLike: 'sembra un agente di polizia' }, trustShift: -15, respectShift: 0, suspicionShift: 25, moodOffset: { p: 0, a: 0, d: 0 } }] };
  const look = { gender: 'male' as const, apparentAge: 41, physicalDescription: 'Indossa una divisa blu con i bottoni di ottone.' };
  const impression = { matches: [{ category: 0, evidence: 'Indossa una divisa blu' }] };
  const { llm, calls } = fakeLlm({ impression });
  const store = new MemoryStore();
  const { InMemoryImpressions } = { InMemoryImpressions: (await import('../psyche/impression')).ImpressionCache };
  const impressions = new InMemoryImpressions();
  const deps = { llm, store, world: fakeWorld(null, null, look).world, impressions, now: () => now };

  const first = await respond(withAttitude, [player('Buonasera')], deps);
  assert.deepEqual(first!.debug.steps.map((x) => x.step).slice(0, 3), ['impression', 'read', 'appraisal']);
  assert.deepEqual(first!.debug.impressions, [{ category: 'sembra un agente di polizia', evidence: 'Indossa una divisa blu' }]);
  assert.ok(first!.debug.appearanceSeen.some((l) => l.includes('divisa blu')));
  assert.ok(first!.debug.relation!.suspicion > 50, 'il sospetto parte più alto di quello di uno sconosciuto qualunque');
  assert.equal(calls.schemas.filter((x) => x.includes('matches')).length, 1);

  const second = await respond(withAttitude, [player('Buonasera'), { characterId: bot.characterId, characterName: bot.name, content: 'Salve.' }, player('Una birra')], deps);
  assert.equal(second!.debug.steps.some((x) => x.step === 'impression'), false, 'in cache: nessuna chiamata');
  assert.equal(calls.schemas.filter((x) => x.includes('matches')).length, 1);
  assert.equal(second!.debug.impressions.length, 1);
});

test('step spento o scheda senza categorie a parole: nessuna chiamata di impressione', async () => {
  const look = { gender: 'male' as const, physicalDescription: 'Indossa una divisa blu.' };
  const withAttitude = { ...bot, attitudes: [{ match: { appearsLike: 'sembra un agente di polizia' }, trustShift: 0, respectShift: 0, suspicionShift: 25, moodOffset: { p: 0, a: 0, d: 0 } }] };
  const a = fakeLlm();
  await respond(withAttitude, [player('Ciao')], { llm: a.llm, store: new MemoryStore(), world: fakeWorld(null, null, look).world, pipeline: { impression: false }, now: () => now });
  assert.equal(a.calls.schemas.some((x) => x.includes('matches')), false);
  const b = fakeLlm();
  await respond(bot, [player('Ciao')], { llm: b.llm, store: new MemoryStore(), world: fakeWorld(null, null, look).world, now: () => now });
  assert.equal(b.calls.schemas.some((x) => x.includes('matches')), false);
});

test('il giudice segnala una frase inventata: si riscrive con la correzione e si tiene la migliore', async () => {
  let texts = 0;
  const feedback: string[] = [];
  const base = fakeLlm();
  const llm: Llm = {
    ...base.llm,
    generate: async (m) => { texts++; feedback.push(m[1]!.content); return texts === 1 ? '*Annuisce.* Ieri ho visto Tom Reed al molo.' : '*Annuisce.* Non so nulla di Tom Reed.'; },
    generateJson: async (m, s, o) => {
      if (((s as { required?: string[] }).required ?? []).join(',') !== 'sentences') return base.llm.generateJson(m, s, o);
      const said = m[1]!.content.includes('Ieri ho visto');
      return { sentences: said ? [{ n: 1, claim: '', kind: 'altro', proof: '', complete: false, asOwnSight: false, address: 'nessuno', otherGender: 'nessuno' }, { n: 2, claim: 'ha visto Tom Reed', kind: 'fatto', proof: '', complete: false, asOwnSight: false, address: 'nessuno', otherGender: 'nessuno' }] : [{ n: 1, claim: '', kind: 'altro', proof: '', complete: false, asOwnSight: false, address: 'nessuno', otherGender: 'nessuno' }, { n: 2, claim: '', kind: 'altro', proof: '', complete: false, asOwnSight: false, address: 'nessuno', otherGender: 'nessuno' }] };
    },
  };
  const result = await respond(bot, [player('Sapete di Tom Reed?')], { llm, store: new MemoryStore(), world: fakeWorld().world, now: () => now });
  assert.equal(texts, 2, 'una sola riscrittura: la seconda bozza è pulita');
  assert.match(feedback[1]!, /Correzione della bozza precedente/);
  assert.equal(result!.content, '*Annuisce.* Non so nulla di Tom Reed.');
  assert.equal(result!.debug.rewrites, 1);
});

test('registro deciso una volta e salvato nel rapporto: la seconda battuta usa lo stesso', async () => {
  const store = new MemoryStore();
  const deps = { llm: fakeLlm().llm, store, world: fakeWorld(null, null, { gender: 'male' as const, apparentAge: 41 }).world, now: () => now };
  const first = await respond(bot, [player('Buonasera')], deps);
  assert.equal(first!.debug.relation!.address, 'Lei', 'adulto sconosciuto: Lei');
  const young = await respond(testBot({ address: 'tu' }), [player('Ciao')], { ...deps, store: new MemoryStore(), world: fakeWorld(null, null, { gender: 'male' as const, apparentAge: 41 }).world });
  assert.equal(young!.debug.relation!.address, 'tu', 'la scheda del bot vince sull\'aspetto');
});
