import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LlmError, OpenRouterClient, type OpenRouterOptions } from '../OpenRouterClient';

const silent = { info() {}, warn() {}, error() {} };
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const completion = (content: string) => json(200, { choices: [{ message: { content }, finish_reason: 'stop' }], usage: { total_tokens: 10 } });
const keyOk = () => json(200, { data: { limit_remaining: 5 } });

function client(handler: (url: string, init?: RequestInit) => Response, extra: Partial<OpenRouterOptions> = {}) {
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  let clock = 1_000_000;
  const llm = new OpenRouterClient({
    apiKey: 'k', model: 'm', timeoutMs: 1000, okTtlMs: 60_000, failTtlMs: 30_000, noCreditCooldownMs: 300_000, log: silent,
    now: () => clock,
    fetchImpl: (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
      return handler(String(url), init);
    }) as typeof fetch,
    ...extra,
  });
  return { llm, calls, advance: (ms: number) => { clock += ms; } };
}

const request = { system: 's', user: 'u', maxTokens: 50, temperature: 0.3 };

test('senza chiave: non disponibile e nessuna chiamata', async () => {
  const { llm, calls } = client(() => keyOk(), { apiKey: undefined });
  assert.deepEqual(await llm.status(), { ok: false, reason: 'AI_NOT_CONFIGURED' });
  await assert.rejects(llm.generate(request), (e: unknown) => e instanceof LlmError && e.code === 'AI_NOT_CONFIGURED');
  assert.equal(calls.length, 0);
});

test('chiede un fornitore che non conserva i testi', async () => {
  const { llm, calls } = client(() => completion('ciao'));
  assert.equal((await llm.generate(request)).text, 'ciao');
  assert.deepEqual(calls[0]?.body?.provider, { require_parameters: true, data_collection: 'deny' });
});

test('402: si spegne subito, non richiama e si riaccende dopo la pausa', async () => {
  let broke = true;
  const { llm, calls, advance } = client((url) => (url.endsWith('/key') ? keyOk() : broke ? json(402, {}) : completion('ok')));
  await assert.rejects(llm.generate(request), (e: unknown) => e instanceof LlmError && e.code === 'AI_NO_CREDIT');
  assert.deepEqual(await llm.status(), { ok: false, reason: 'AI_NO_CREDIT' });
  await assert.rejects(llm.generate(request));
  assert.equal(calls.length, 1);
  broke = false;
  advance(300_001);
  assert.deepEqual(await llm.status(), { ok: true });
  assert.equal((await llm.generate(request)).text, 'ok');
});

test('chiave con limite esaurito: non disponibile; il controllo ha una cache', async () => {
  const { llm, calls } = client(() => json(200, { data: { limit_remaining: 0 } }));
  assert.equal((await llm.status()).reason, 'AI_NO_CREDIT');
  await llm.status();
  assert.equal(calls.length, 1);
});

test('JSON non valido o risposta vuota: errore, mai un valore inventato', async () => {
  const bad = client(() => completion('non json'));
  await assert.rejects(bad.llm.generateJson({ ...request, schema: { type: 'object' } }), (e: unknown) => e instanceof LlmError && e.code === 'AI_INVALID_RESPONSE');
  const empty = client(() => completion(''));
  await assert.rejects(empty.llm.generate(request), (e: unknown) => e instanceof LlmError && e.code === 'AI_INVALID_RESPONSE');
});
