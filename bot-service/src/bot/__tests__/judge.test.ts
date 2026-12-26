import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedbackFor, judgeReply, refine, withoutFlagged, type JudgeInput } from '../mind/judge';
import { repeatedFrom } from '../mind/repeat';
import { addressLine, decideAddress } from '../mind/address';
import { buildBrief } from '../mind/write';
import type { Llm } from '../../shared/ollama';

const row = (over: Record<string, unknown> = {}) => ({ n: 1, claim: '', kind: 'altro', proof: '', complete: false, asOwnSight: false, address: 'nessuno', otherGender: 'nessuno', ...over });
const llmWith = (rows: (text: string) => unknown[]): Llm => ({ generate: async () => '', generateJson: async (m) => ({ sentences: rows(m[1]!.content).map((r, i) => ({ ...(r as object), n: i + 1 })) }) });
const input: JudgeInput = { botName: 'Barnaby', sources: [{ text: "Sei Barnaby Finch, barista di una taverna dell'East End." }, { text: 'Nebbia fitta sul Tamigi: i traghetti rallentano.' }, { text: 'Ho visto Tom Reed su una chiatta.', hearsay: true }], address: 'Lei', gender: 'female' };

test('giudice: un fatto senza prova copiata da una fonte vera è un\'invenzione; la prova breve non vale', async () => {
  const llm = llmWith(() => [
    row({ claim: "c'è nebbia", kind: 'fatto', proof: 'Nebbia fitta sul Tamigi', complete: true }),
    row({ claim: 'la chiesa è chiusa', kind: 'fatto', proof: 'la chiesa è chiusa', complete: true }),
    row({ claim: 'è il padrone', kind: 'fatto', proof: 'il padrone', complete: true }),
  ]);
  const r = await judgeReply(llm, input, "C'è nebbia sul fiume. La chiesa è chiusa il lunedì. Il padrone non c'è.");
  assert.deepEqual(r.flags.map((f) => f.sentence), [1, 2]);
  assert.ok(r.flags.every((f) => f.reason === 'invenzione'));
});

test('giudice: ciò che si dice di sé conta solo se aggiunge qualcosa che la persona non dice', async () => {
  const llm = llmWith(() => [row({ claim: 'ha una cantina', kind: 'sé', complete: false }), row({ claim: 'è un barista', kind: 'sé', complete: true })]);
  const r = await judgeReply(llm, input, 'Ho una cantina. Faccio il barista.');
  assert.deepEqual(r.flags.map((f) => f.sentence), [0]);
});

test('giudice: la voce sentita da altri non si riporta come vista di persona; registro e genere contano', async () => {
  const llm = llmWith(() => [
    row({ claim: 'Tom su una chiatta', kind: 'fatto', proof: 'Ho visto Tom Reed su una chiatta', complete: true, asOwnSight: true }),
    row({ address: 'tu' }),
    row({ otherGender: 'maschile' }),
    row({ address: 'Lei', otherGender: 'femminile' }),
  ]);
  const r = await judgeReply(llm, input, 'Ho visto Tom. Siediti. Benvenuto. Si accomodi, signora.');
  assert.deepEqual(r.flags.map((f) => f.reason), ['racconto-altrui', 'registro', 'genere']);
  assert.equal(withoutFlagged(r.sentences, r.flags), 'Si accomodi, signora.');
  assert.match(feedbackFor(input, r.flags), /Lei/);
});

test('un giudizio che non arriva non è «nessun problema»: si riprova e poi lo si segnala', async () => {
  let calls = 0;
  const llm: Llm = { generate: async () => '', generateJson: async () => { calls++; throw new Error('JSON troncato'); } };
  const r = await judgeReply(llm, input, 'Buonasera.');
  assert.equal(calls, 2);
  assert.equal(r.failed, true);
  assert.deepEqual(r.flags, []);
});

test('rifinitura: si riscrive con la correzione, si tiene la migliore e in ultimo si tolgono le frasi segnalate', async () => {
  const llm = llmWith((text) => text.split('\n').filter((l) => /^\d+\. /.test(l) && !l.includes('(azione)')).slice(-2).length >= 0 ? text.split('[BATTUTA]')[1]!.trim().split('\n').map((l) => (l.includes('Ho visto') ? row({ claim: 'x', kind: 'fatto' }) : row())) : []);
  let asked = 0;
  const fixed = await refine(llm, input, 'Ho visto un uomo.', async () => { asked++; return 'Non so nulla.'; });
  assert.equal(fixed.content, 'Non so nulla.');
  assert.equal(fixed.rewrites, 1);
  assert.equal(asked, 1);
  const stuck = await refine(llm, input, 'Ho visto un uomo. Buonasera.', async () => 'Ho visto un uomo. Ciao.', 2);
  assert.equal(stuck.rewrites, 2);
  assert.doesNotMatch(stuck.content, /visto/);
});

test('ripetizioni: frasi e aperture già usate si riconoscono, la grammatica comune no', () => {
  const before = ['*Pulisce un bicchiere con uno straccio asciutto.* Buonasera, signora.'];
  assert.ok(repeatedFrom('*Pulisce un bicchiere con uno straccio asciutto.* Cosa le porto?', before).length > 0);
  assert.deepEqual(repeatedFrom('*Guarda fuori dalla finestra.* Che serata strana, signora.', before), []);
});

test('registro: scheda del bot > aspetto; una volta deciso resta; il genere è un dato, non un indovinello', () => {
  assert.equal(decideAddress({ relation: null, appearance: { apparentAge: 41 } }), 'Lei');
  assert.equal(decideAddress({ relation: null, appearance: { apparentAge: 12 } }), 'tu');
  assert.equal(decideAddress({ relation: null, botAddress: 'voi', appearance: { apparentAge: 12 } }), 'voi');
  assert.equal(decideAddress({ relation: { address: 'tu' } as never, botAddress: 'Lei', appearance: { apparentAge: 60 } }), 'tu');
  assert.match(addressLine('Lei', 'female').join(' '), /LEI/);
  assert.match(addressLine('Lei', 'female').join(' '), /una donna/);
  assert.match(addressLine('tu', undefined).join(' '), /Non sai se l'altro è un uomo o una donna/);
});

test('scheda: contiene persona, sezioni, forma di cortesia, promesse e i cinque principi, senza misure di lunghezza', () => {
  const brief = buildBrief({ persona: 'Sei Barnaby.', sections: ['--- IL TUO CARATTERE ---'], address: ['Dagli del LEI, sempre.'], promised: ['A questa persona hai promesso: X'] });
  for (const needle of ['Sei Barnaby.', 'IL TUO CARATTERE', 'Dagli del LEI', 'COSA HAI PROMESSO', '5. Non ripetere']) assert.ok(brief.includes(needle), needle);
  assert.doesNotMatch(brief, /caratteri|parole\)/);
});

test('proofSource: una prova fatta di pezzi, ciascuno copiato da una fonte, regge; un pezzo inventato no', async () => {
  const { proofSource } = await import('../mind/judge');
  const src = [{ text: 'il cielo è sereno' }, { text: 'fa freddo' }];
  assert.ok(proofSource('il cielo è sereno, ma fa freddo', src));
  assert.ok(proofSource('il cielo è sereno, fa freddo', src));
  assert.equal(proofSource('il cielo è sereno, c\'è un mercato in piazza', src), undefined);
  assert.equal(proofSource('freddo', src), undefined);
});
