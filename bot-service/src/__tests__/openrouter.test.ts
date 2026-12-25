import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../config';
import { OpenRouterClient } from '../shared/openrouter';

const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }), { status: 200 });
const msgs = [{ role: 'system' as const, content: 's' }, { role: 'user' as const, content: 'u' }];
const opts = { temperature: 0.5, numPredict: 100 };

test('openrouter: manda modello, tetto di token e niente raccolta dei testi; estrae il JSON', async () => {
  let sent: Record<string, unknown> = {};
  const llm = new OpenRouterClient('k', 'google/x', (async (_u: unknown, init?: RequestInit) => { sent = JSON.parse(String(init?.body)); return ok('Ecco: {"a":1} fine'); }) as typeof fetch);
  assert.deepEqual(await llm.generateJson(msgs, { type: 'object' }, opts), { a: 1 });
  assert.equal(sent['model'], 'google/x');
  assert.equal(sent['max_tokens'], 100);
  assert.deepEqual(sent['provider'], { require_parameters: true, data_collection: 'deny' });
});

test('openrouter: riprova su 429, non su 402', async () => {
  let n = 0;
  const flaky = new OpenRouterClient('k', 'm', (async () => (++n === 1 ? new Response('', { status: 429 }) : ok('ciao'))) as typeof fetch);
  assert.equal(await flaky.generate(msgs, opts), 'ciao');
  assert.equal(n, 2);
  let calls = 0;
  const broke = new OpenRouterClient('k', 'm', (async () => { calls += 1; return new Response('', { status: 402 }); }) as typeof fetch);
  await assert.rejects(broke.generate(msgs, opts), /credito/);
  assert.equal(calls, 1);
});

test('config: con openrouter la chiave è obbligatoria e il modello è quello di OpenRouter', () => {
  const base = { MONGODB_URI: 'mongodb://localhost:27017/botservice' };
  assert.throws(() => loadConfig({ ...base, LLM_PROVIDER: 'openrouter' }), /OPENROUTER_API_KEY/);
  const c = loadConfig({ ...base, LLM_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'k' });
  assert.equal(c.model, 'google/gemma-4-26b-a4b-it');
  assert.equal(loadConfig(base).provider, 'ollama');
});

test('openrouter: se nessun fornitore accetta `reasoning`, riprova senza e lo ricorda', async () => {
  const bodies: Record<string, unknown>[] = [];
  const llm = new OpenRouterClient('k', 'm', (async (_u: unknown, init?: RequestInit) => {
    const b = JSON.parse(String(init?.body)) as Record<string, unknown>; bodies.push(b);
    return 'reasoning' in b ? new Response(JSON.stringify({ error: { message: 'No endpoints found that can handle the requested parameters' } }), { status: 404 }) : ok('ciao');
  }) as typeof fetch);
  assert.equal(await llm.generate(msgs, opts), 'ciao');
  assert.equal(await llm.generate(msgs, opts), 'ciao');
  assert.deepEqual(bodies.map((b) => 'reasoning' in b), [true, false, false]);
});
