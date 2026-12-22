import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAndRewrite } from '../psyche/repair';
import { removeUnsupported } from '../psyche/verify';
import type { Llm } from '../../shared/ollama';

const timed = <T>(_: string, fn: () => Promise<T>) => fn();
/** Boccia le frasi che contengono «porto»; come orfana indica la seconda rimasta. */
const llm: Llm = {
  generate: async () => '',
  generateJson: async (messages, schema) => {
    if ((schema as { required: string[] }).required[0] === 'orphans') return { orphans: [2] };
    const lines = messages[1]!.content.split('[FRASI]\n')[1]!.split('\n');
    return { sentences: lines.map((l, i) => ({ n: i + 1, claim: l.includes('porto'), source: '' })) };
  },
};
const opts = { botName: 'Barnaby', known: [], said: 'Dov\'è Tom?' };
const bad = '*Versa il gin.* Lavorava al porto. Un tipo duro, lui. Buonasera.';

test('bocciata: si riscrive e passa intera la prima pulita', async () => {
  let writes = 0;
  const out = await checkAndRewrite(llm, opts, bad, async () => { writes++; return '*Annuisce.* Non ne so nulla.'; }, timed);
  assert.equal(writes, 1);
  assert.equal(out.content, '*Annuisce.* Non ne so nulla.');
  assert.deepEqual(out.removed, ['Lavorava al porto.']);
});

test('nessuna riscrittura passa: si taglia, orfane comprese, dopo due tentativi', async () => {
  let writes = 0;
  const out = await checkAndRewrite(llm, opts, bad, async () => { writes++; return bad; }, timed);
  assert.equal(writes, 2);
  assert.equal(out.content, '*Versa il gin.* Buonasera.');
});

test('una promessa condizionale non si boccia', async () => {
  const out = await removeUnsupported(llm, 'Barnaby', 'Se sentirò qualcosa dal porto, ve lo farò sapere.', [], 'x');
  assert.deepEqual(out.removed, []);
});

test('un racconto altrui ripetuto in prima persona si boccia, anche se la fonte esiste', async () => {
  const { stolenAccount } = await import('../psyche/verify');
  const heard = ['Ieri notte ho visto Tom Reed salire su una chiatta diretta a Gravesend'];
  assert.equal(stolenAccount('Ieri notte ho visto Tom Reed salire su una chiatta diretta a Gravesend.', heard), true);
  assert.equal(stolenAccount('Un avventore ha visto Tom Reed salire su una chiatta.', heard), false);
  assert.equal(stolenAccount('Vi verso il gin.', heard), false);
});

test('anche con una premessa, la citazione in prima persona è bocciata', async () => {
  const { stolenAccount } = await import('../psyche/verify');
  const heard = ['Ieri notte ho visto Tom Reed salire su una chiatta diretta a Gravesend'];
  assert.equal(stolenAccount('Ho sentito un sussurro: Ieri notte ho visto Tom Reed salire su una chiatta diretta a Gravesend.', heard), true);
  assert.equal(stolenAccount('Ho sentito dire che ieri notte Tom Reed è salito su una chiatta diretta a Gravesend.', heard), false);
});
