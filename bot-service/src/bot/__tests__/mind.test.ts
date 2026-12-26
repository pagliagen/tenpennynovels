import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cluesOf, factsAboutOther, readMessage, voicesOf } from '../mind/read';
import { commitmentsIn } from '../mind/remember';
import type { Llm } from '../../shared/ollama';

const llmJson = (value: unknown): Llm => ({ generate: async () => '', generateJson: async () => value });
const base = { botName: 'Barnaby', otherName: 'Tibbi', open: [{ about: 'notizie su Tom Reed', mine: false }, { about: 'una cosa sua', mine: true }] };

test('leggere: una citazione che non è nel messaggio, o un campo fuori elenco, non entra', async () => {
  const text = 'Mia sorella Meg è malata. Ho visto una chiatta al molo di Limehouse stanotte.';
  const r = await readMessage(llmJson({
    items: [
      { quote: 'Mia sorella Meg è malata', fact: 'La sorella Meg è malata', about: 'self', confidential: false },
      { quote: 'una frase mai scritta da nessuno', fact: 'Qualcosa di inventato', about: 'world', confidential: false },
      { quote: 'Ho visto una chiatta al molo di Limehouse', fact: 'Una chiatta a Limehouse', about: 'sconosciuto', confidential: false },
      { quote: 'Ho visto una chiatta al molo di Limehouse', fact: 'Una chiatta a Limehouse', about: 'world', confidential: false },
    ],
    touches: [1, 2, 9],
  }), { ...base, playerText: text });
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.touches, [1], 'l\'impegno chiesto da chi scrive e quello inesistente non sono agganci');
  assert.deepEqual(factsAboutOther(r), ['La sorella Meg è malata']);
});

test('leggere: la vita di chi parla e le confidenze non diventano voci; un indizio serve solo se tocca un solo impegno', async () => {
  const text = 'Ho perso il lavoro oggi. Due sere fa al molo di Limehouse ho visto una chiatta. Non dite che Carlo era al faro con loro.';
  const reading = { items: [
    { quote: 'Ho perso il lavoro oggi', fact: 'Ha perso il lavoro', about: 'self', confidential: false },
    { quote: 'Due sere fa al molo di Limehouse ho visto una chiatta', fact: 'Una chiatta a Limehouse', about: 'world', confidential: false },
    { quote: 'Non dite che Carlo era al faro con loro', fact: 'Carlo era al faro', about: 'other', confidential: true },
  ], touches: [1] };
  const r = await readMessage(llmJson(reading), { ...base, playerText: text });
  assert.deepEqual(voicesOf(r).map((i) => i.fact), ['Una chiatta a Limehouse']);
  assert.equal(cluesOf(r)?.promise, 1);
  const two = await readMessage(llmJson({ ...reading, touches: [1, 2] }), { ...base, open: [...base.open.slice(0, 1), { about: 'altro', mine: false }], playerText: text });
  assert.equal(cluesOf(two), null, 'con due impegni toccati non si indovina a chi servono');
  const failing = await readMessage({ generate: async () => '', generateJson: async () => { throw new Error('giù'); } }, { ...base, playerText: text });
  assert.deepEqual(failing, { items: [], touches: [] }, 'se il modello cade non si inventa nulla');
});

test('ricordare: conta solo l\'impegno, e il soggetto lo rimette il codice se l\'altro l\'ha scritto davvero', async () => {
  const player = 'Cerco mio cugino Tom Reed, sparito dai Docks. Me lo promettete?';
  const reply = "*Annuisce.* Ecco la birra. Terrò d'occhio ogni avventore che entra.";
  const out = (kind: string, subject: string) => llmJson({ promises: [
    { quote: 'Ecco la birra', about: 'Servire la birra subito.', subject: '', kind: 'servizio' },
    { quote: "Terrò d'occhio ogni avventore che entra", about: "Barnaby si impegna a tenere d'occhio ogni cliente.", subject, kind },
  ] });
  const input = { botName: 'Barnaby', otherName: 'Linda', playerText: player, reply };
  const real = await commitmentsIn(out('impegno', 'Tom Reed'), input);
  assert.equal(real.length, 1);
  assert.match(real[0]!.about, /Tom Reed/);
  assert.doesNotMatch((await commitmentsIn(out('impegno', 'Jack Dawson'), input))[0]!.about, /Dawson/);
  assert.deepEqual(await commitmentsIn(out('consiglio', 'Tom Reed'), input), [], 'un consiglio non è un impegno');
});

test('ricordare: le azioni tra asterischi non sono promesse e il testo mandato al modello è solo parlato', async () => {
  let seen = '';
  const llm: Llm = { generate: async () => '', generateJson: async (m) => { seen = m[1]!.content; return { promises: [{ quote: 'Prende nota del nome', about: 'Barnaby prende nota del nome di Tom Reed.', subject: 'Tom Reed', kind: 'impegno' }] }; } };
  const out = await commitmentsIn(llm, { botName: 'Barnaby', otherName: 'Tibbi', playerText: 'Ho visto Tom Reed su una chiatta.', reply: '*Prende nota del nome.* Mi dica altro.' });
  assert.deepEqual(out, []);
  assert.doesNotMatch(seen, /Prende nota/);
});

test('hasSpeech: i gesti tra asterischi non sono una risposta', async () => {
  const { hasSpeech } = await import('../mind/repeat');
  assert.equal(hasSpeech('*Si asciuga una macchia invisibile sul banco con lo straccio*'), false);
  assert.equal(hasSpeech('*Passa il panno.* *Alza gli occhi.*'), false);
  assert.equal(hasSpeech('*Passa il panno.* Non ne ho, signora.'), true);
  assert.equal(hasSpeech('Sì.'), false);
});
