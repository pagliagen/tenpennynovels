import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeUnsupported } from '../psyche/verify';
import type { Llm } from '../../shared/ollama';

const content = '*Versa il gin.* Buonasera. Quel nome gira tra i moli. Si dice che la nebbia sia fitta. Come si chiama?';
const known = ['Nebbia fitta sul Tamigi: i traghetti procedono a rilento.'];
const llm = (sentences: unknown): Llm => ({ generate: async () => '', generateJson: async () => ({ sentences }) });

test('resta ciò che ha riscontro; l\'inventato esce, anche se il modello cita una fonte che non esiste', async () => {
  const out = await removeUnsupported(llm([
    { n: 1, claim: false, source: '' }, { n: 2, claim: false, source: '' },
    { n: 3, claim: true, source: 'quel nome gira tra i moli' },
    { n: 4, claim: true, source: 'Nebbia fitta sul Tamigi' },
    { n: 5, claim: true, source: '' },
  ]), 'Barnaby', content, known, 'x');
  assert.deepEqual(out.removed, ['Quel nome gira tra i moli.']);
  assert.equal(out.content, '*Versa il gin.* Buonasera. Si dice che la nebbia sia fitta. Come si chiama?');
});

test('se il controllo fallisce restano solo azioni e domande', async () => {
  const broken: Llm = { generate: async () => '', generateJson: async () => { throw new Error('giù'); } };
  const out = await removeUnsupported(broken, 'Barnaby', content, known, 'x');
  assert.equal(out.content, '*Versa il gin.* Come si chiama?');
});

test('scaletta: un punto che finge di sapere diventa «non ne so nulla», salvo che ci sia davvero qualcosa da riferire', async () => {
  const { honestPoints } = await import('../pipeline/plan');
  const points = ['Serve il gin', 'Conferma di aver sentito parlare di Tom Reed e del suo lavoro al porto', 'Dice di non aver sentito nulla'];
  assert.deepEqual(honestPoints(points, []), ['Serve il gin', 'Dice chiaramente di non saperne nulla di preciso', 'Dice di non aver sentito nulla']);
  assert.deepEqual(honestPoints(points, ['Cose che hai sentito dire da altri (voci)']), points);
});

test('chi è lui: il nome e il passato riassunto dalla persona restano; un mestiere inventato esce', async () => {
  const persona = 'Sei Barnaby Finch, barista di una taverna. Hai quarantasei anni, ex marinaio, da molti anni dietro il bancone.';
  const text = 'Mi chiamo Barnaby Finch. Ho passato la vita in mare da marinaio. Sono stato capitano di una baleniera.';
  const out = await removeUnsupported(llm([
    { n: 1, claim: true, source: '' },
    { n: 2, claim: true, source: 'ex marinaio, da molti anni' },
    { n: 3, claim: true, source: 'ex marinaio, capitano' },
  ]), 'Barnaby Finch', text, [persona], 'Siete il padrone?', [], [persona]);
  assert.deepEqual(out.removed, ['Sono stato capitano di una baleniera.']);
});

test('i ruoli che la persona non ha escono; negarli va bene; quelli della persona restano', async () => {
  const { inventedRole } = await import('../psyche/verify');
  const self = 'sei barnaby finch barista di una taverna ex marinaio dietro il bancone';
  assert.equal(inventedRole('Sì, sono io che tengo le chiavi di questo posto.', self), true);
  assert.equal(inventedRole('Sono il padrone del locale.', self), true);
  assert.equal(inventedRole('No, non sono il padrone: sono il barista.', self), false);
  assert.equal(inventedRole('Sono il barista, dietro il bancone da molti anni.', self), false);
  assert.equal(inventedRole('Sono il proprietario.', `${self} proprietario`), false);
});

test('negare di essere il padrone, quando la persona è un barista, è coerente e resta', async () => {
  const { roleDenial } = await import('../psyche/verify');
  const self = 'sei barnaby finch barista di una taverna ex marinaio';
  assert.equal(roleDenial('No, non sono io il padrone del locale.', self), true);
  assert.equal(roleDenial('Sono il padrone.', self), false);
  const out = await removeUnsupported(llm([{ n: 1, claim: true, source: '' }]), 'Barnaby Finch', 'No, non sono io il padrone del locale.', [self], 'Siete il padrone?', [], [self]);
  assert.deepEqual(out.removed, []);
});
