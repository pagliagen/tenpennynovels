import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testBot } from './fixtures';
import { SELF_TALK, extractMemories, heardLines, promiseLines, sharesGossip, withheldLine } from '../psyche/promises';
import { updateSummary } from '../psyche/memory';
import type { TurnContext } from '../pipeline/types';
import type { Llm } from '../../shared/ollama';

const now = new Date('2026-12-21T18:00:00Z');
const ctx = { bot: testBot(), history: [{ characterId: 'p1', characterName: 'Straniero', content: 'Cerco mio fratello.' }] } as unknown as TurnContext;
const llmJson = (value: unknown): Llm => ({ generate: async () => '', generateJson: async () => value });
const reply = '*Annuisce.* Terrò le orecchie aperte per tuo fratello, lasciami due penny.';

test('promessa: entra solo se le parole citate sono davvero nella risposta', async () => {
  const about = 'Ascoltare le voci sul fratello dello straniero.';
  const { promises: good } = await extractMemories(llmJson({ promises: [{ quote: 'Terrò le orecchie aperte', about }], news: [] }), ctx, 'p1', 'Anna', 'Cerco mio fratello.', reply, [], [], now);
  assert.equal(good.length, 1);
  assert.equal(good[0]!.playerId, 'p1');
  const { promises: invented } = await extractMemories(llmJson({ promises: [{ quote: 'Ti troverò io tuo fratello', about }], news: [] }), ctx, 'p1', 'Anna', 'x', reply, [], [], now);
  assert.equal(invented.length, 0);
});

test('indizio: lo aggiunge un ALTRO, con parole sue, e torna a chi aveva chiesto', async () => {
  const { promises: [p] } = await extractMemories(llmJson({ promises: [{ quote: 'Terrò le orecchie aperte', about: 'Ascoltare le voci sul fratello.' }], news: [] }), ctx, 'p1', 'Anna', 'x', reply, [], [], now);
  const said = 'Ieri ho visto un ragazzo biondo salire su una chiatta.';
  const llm = llmJson({ promises: [], news: [{ n: 1, secret: false, quote: 'un ragazzo biondo salire su una chiatta' }] });
  assert.equal((await extractMemories(llm, ctx, 'p1', 'Anna', said, 'Bene.', [p!], [], now)).promises.length, 0, 'chi ha chiesto non si dà indizi da solo');
  const { promises: [updated] } = await extractMemories(llm, ctx, 'p2', 'Carlo', said, 'Bene.', [p!], [], now);
  assert.equal(updated!.clues.length, 1);
  assert.match(promiseLines([updated!], 'p1').join(' '), /chiatta/);
  const forOthers = promiseLines([updated!], 'p3').join(' ');
  assert.match(forOthers, /discreto/);
  assert.doesNotMatch(promiseLines([{ ...p!, knownAs: 'Anna Reed', about: 'Informare Anna Reed se sente di Tom Reed; Anna aspetta.' }], 'p3').join(' '), /Anna/, 'il nome di chi ha chiesto è tolto anche se sta nel testo della promessa');
  assert.doesNotMatch(forOthers, /chiatta|Anna/, 'a un terzo non si passano indizi né il nome di chi ha chiesto');
});

test('riassunto: se il modello fallisce lo scambio resta comunque salvato', async () => {
  const broken: Llm = { generate: async () => '', generateJson: async () => { throw new Error('giù'); } };
  const summary = await updateSummary(broken, ctx, 'Si sono già visti.', reply);
  assert.match(summary, /^Si sono già visti\./);
  assert.match(summary, /Cerco mio fratello/);
});

test('voci: le notizie valgono con tutti gli altri, le confidenze no, e chi le ha dette non si nomina', async () => {
  const said = 'Sono Carlo e al molto vecchio faro Carlo ha visto dei contrabbandieri. Fra noi: ho debiti col banco.';
  const llm = llmJson({ promises: [], news: [
    { quote: 'al molto vecchio faro Carlo ha visto dei contrabbandieri', secret: false, n: 0 },
    { quote: 'ho debiti col banco', secret: true, n: 0 },
    { quote: 'una cosa mai detta da nessuno', secret: false, n: 0 },
  ] });
  const { heard } = await extractMemories(llm, ctx, 'p2', 'Carlo', said, 'Capisco.', [], [], now);
  assert.equal(heard.length, 1);
  const lines = heardLines(heard, 'p3', 'Che succede al faro?').join(' ');
  assert.match(lines, /contrabbandieri/);
  assert.doesNotMatch(lines, /Carlo/);
  assert.deepEqual(heardLines(heard, 'p2', 'Il faro?'), [], 'a chi l\'ha detta non si ripete come voce altrui');
});

test('un consiglio non è una promessa: serve un futuro in prima persona', async () => {
  const advice = '*Posa il boccale.* Però tieni d\'occhio le tasche vicino a London Bridge.';
  const llm = llmJson({ promises: [{ quote: 'Però tieni d\'occhio le tasche', about: 'Dare un consiglio sui ladri.' }], news: [] });
  assert.equal((await extractMemories(llm, ctx, 'p1', 'Anna', 'x', advice, [], [], now)).promises.length, 0);
});

test('una confidenza non diventa indizio per chi aveva chiesto', async () => {
  const open = [{ id: '1', botId: 'b', playerId: 'p1', playerName: 'Anna', about: 'Informare se si sente del fratello Tom.', clues: [], createdAt: now }];
  const llm = llmJson({ promises: [], news: [{ quote: 'ho visto Tom salire su una chiatta', secret: true, n: 1 }] });
  const out = await extractMemories(llm, ctx, 'p2', 'Carlo', 'Resti fra noi: ho visto Tom salire su una chiatta.', 'Capisco.', open, [], now);
  assert.deepEqual(out, { promises: [], heard: [] });
});

test('fiducia: le voci solo a chi se l\'è guadagnata; la parola data salta se la fiducia è rotta', () => {
  assert.equal(sharesGossip({ trust: 49, suspicion: 30 }, 50), false);
  assert.equal(sharesGossip({ trust: 50, suspicion: 30 }, 50), true);
  assert.equal(sharesGossip({ trust: 90, suspicion: 70 }, 50), false);
  const p = { id: '1', botId: 'b', playerId: 'p1', playerName: 'Anna', about: 'Informare se si sente di Tom.', clues: [{ fromId: 'p2', fromName: 'Carlo', quote: 'visto su una chiatta', at: now }], createdAt: now };
  assert.match(promiseLines([p], 'p1').join(' '), /chiatta/);
  assert.doesNotMatch(promiseLines([p], 'p1', true).join(' '), /chiatta/);
  assert.deepEqual(promiseLines([p], 'p3', true), []);
});

test('voce pertinente ma fiducia scarsa: lo sa e non può negarlo; senza voce pertinente non dice nulla', () => {
  const heard = [{ id: '1', botId: 'b', fromId: 'p2', fromName: 'Carlo', quote: 'ho visto Tom Reed salire su una chiatta', at: now }];
  assert.match(withheldLine(heard, 'p1', 'Avete notizie di Tom Reed?').join(' '), /non dire di non saperne nulla/);
  assert.deepEqual(withheldLine(heard, 'p1', 'Un gin, per favore.'), []);
  assert.deepEqual(withheldLine(heard, 'p2', 'Tom Reed?'), [], 'a chi l\'ha detta non serve');
});

test('le richieste rivolte al bot non diventano voci', async () => {
  const said = 'Se sentite una sola parola su Tom Reed, venite a dirmelo. Ieri notte ho visto Tom Reed salire su una chiatta.';
  const llm = llmJson({ promises: [], news: [{ quote: 'Se sentite una sola parola su Tom Reed, venite a dirmelo.', secret: false, n: 0 }, { quote: 'Ieri notte ho visto Tom Reed salire su una chiatta.', secret: false, n: 0 }] });
  const { heard } = await extractMemories(llm, ctx, 'p2', 'Carlo', said, 'Capisco.', [], [], now);
  assert.deepEqual(heard.map((h) => h.quote), ['Ieri notte ho visto Tom Reed salire su una chiatta.']);
});

test('i fatti personali di chi parla non diventano voci, la persona scomparsa sì', async () => {
  const said = 'Cucio per una sarta a Whitechapel. Meglio di dove lavoro io. Cerco Tom Reed, da tre giorni nessuno lo vede.';
  const llm = llmJson({ promises: [], news: [{ quote: 'Meglio di dove lavoro io.', secret: false, n: 0 }, { quote: 'Cucio per una sarta a Whitechapel.', secret: false, n: 0 }, { quote: 'Cerco Tom Reed, da tre giorni nessuno lo vede.', secret: false, n: 0 }] });
  const { heard } = await extractMemories(llm, ctx, 'p2', 'Linda', said, 'Capisco.', [], [], now);
  assert.deepEqual(heard.map((h) => h.quote), ['Cerco Tom Reed, da tre giorni nessuno lo vede.']);
});

test('aggancio: il modello giudica, il codice chiede una volta sola e mai a chi non c\'entra', async () => {
  const { findHook, promiseLines } = await import('../psyche/promises');
  const p = { id: '1', botId: 'b', playerId: 'linda', playerName: 'Linda Ashworth', about: 'Barnaby Finch si impegna a informare Linda Ashworth su Tom Reed.', clues: [], createdAt: now };
  const yes = llmJson({ hook: 1 });
  assert.equal(await findHook(yes, [p], 'Lavoro ai Docks, vedo gente che sparisce.', 'Barnaby Finch', []), p);
  assert.equal(await findHook(llmJson({ hook: 0 }), [p], 'Una birra, grazie.', 'Barnaby Finch', []), undefined);
  assert.equal(await findHook(yes, [p], 'Lavoro ai Docks.', 'Barnaby Finch', ['Hai sentito qualcosa su Tom Reed?']), undefined, 'già chiesto');
  assert.equal(await findHook(yes, [p], 'Lavoro ai Docks.', 'Barnaby Finch', ['Cosa ti porta qui?']), p, 'una domanda su altro non conta');
  assert.ok(promiseLines([p], 'tibbi', false, false, p).some((l) => /una sola frase/.test(l) && !/Linda/.test(l)));
  assert.ok(!promiseLines([p], 'tibbi').some((l) => /una sola frase/.test(l)));
});

test('la vita di chi parla non diventa una voce (sorella, padrone, lavoro perso, aneddoti); le voci su altri restano', () => {
  for (const mine of [
    'Mia sorella Meg è a letto con la febbre',
    'Il mio padrone di bottega non anticipa una moneta',
    'Ho perso il lavoro oggi',
    'Ricordo che quel giorno ero sceso al porto e nessuno mi credette',
    'Una volta ho tagliato una stoffa al contrario',
  ]) assert.ok(SELF_TALK.test(mine), `da scartare: ${mine}`);
  for (const rumour of [
    'Ho visto un ragazzo biondo salire su una chiatta',
    'Mi hanno detto che Tom Reed lavorava al porto',
    'Tom Reed è sparito da tre giorni',
    'Si dice che il vecchio faro sia pieno di contrabbandieri',
  ]) assert.ok(!SELF_TALK.test(rumour), `da tenere: ${rumour}`);
});

test('una promessa generica prende il soggetto che l\'altro ha scritto davvero; uno inventato no', async () => {
  const player = 'Cerco mio cugino Tom Reed, sparito dai Docks. Se sentite qualcosa me lo dite?';
  const say = '*Annuisce.* Terrò d\'occhio ogni avventore che entra, signora.';
  const withSubject = (subject: string) => llmJson({ promises: [{ quote: "Terrò d'occhio ogni avventore che entra", about: "Barnaby si impegna a tenere d'occhio ogni cliente.", subject }], news: [] });
  const real = await extractMemories(withSubject('Tom Reed'), ctx, 'p1', 'Linda', player, say, [], [], now);
  assert.match(real.promises[0]!.about, /Tom Reed/);
  const invented = await extractMemories(withSubject('Jack Dawson'), ctx, 'p1', 'Linda', player, say, [], [], now);
  assert.doesNotMatch(invented.promises[0]!.about, /Dawson/, 'un nome che l\'altro non ha scritto non entra');
});
