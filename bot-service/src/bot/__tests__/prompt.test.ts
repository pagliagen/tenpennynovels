import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeReply, MAX_REPLY_CHARS, situationBlock } from '../prompt';

test('sanitize toglie blocchi think, prefisso col nome e a capo', () => {
  const out = sanitizeReply('<think>ragiono\nancora</think>\nMrs. Hargreave: *alza lo sguardo*\nBuonasera.', 'Mrs. Hargreave');
  assert.equal(out, '*alza lo sguardo* Buonasera.');
});

test('sanitize non taglia mai a metà frase quando eccede il limite', () => {
  const sentence = 'Una frase completa e abbastanza lunga da riempire. ';
  const long = sentence.repeat(Math.ceil(MAX_REPLY_CHARS / sentence.length) + 5);
  const out = sanitizeReply(long, 'X');
  assert.ok(out.length <= MAX_REPLY_CHARS);
  assert.ok(out.endsWith('.'));
});

test('sanitize lascia intatta una risposta normale', () => {
  assert.equal(sanitizeReply('Ciao.', 'X'), 'Ciao.');
});

test('chi parla dall\'ingresso viene invitato a entrare', () => {
  const block = situationBlock([
    { characterId: 'p1', characterName: 'John', content: 'Posso prendere da bere?', position: 'Ingresso', positionDescription: 'Punto d\'ingresso alla location' },
  ]).join('\n');
  assert.match(block, /si trova in: Ingresso/);
  assert.match(block, /invitalo a entrare e ad accomodarsi/);
});

test('senza posizione non c\'è il blocco situazione', () => {
  assert.deepEqual(situationBlock([{ characterId: 'p1', characterName: 'John', content: 'Ciao' }]), []);
});

test('sanitize toglie le virgolette: le parole dette non le usano', () => {
  assert.equal(sanitizeReply('*Alza lo sguardo.* \"Entra pure\", dice.', 'X'), '*Alza lo sguardo.* Entra pure, dice.');
});
