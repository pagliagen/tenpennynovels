/**
 * Il modello visto dal gioco: disponibile solo se il worker lo dichiara, errori leggibili.
 *
 *   npx tsx --test src/core/ai/__tests__/LlmClient.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AiGatewayError } from '../AiError';
import { LlmClient } from '../LlmClient';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const client = (handler: () => Response) => new LlmClient({
  url: 'http://worker', okTtlMs: 1000, failTtlMs: 1000, probeTimeoutMs: 100, generateTimeoutMs: 100,
  fetchImpl: (async () => handler()) as typeof fetch,
});

describe('LlmClient', () => {
  it('disponibile solo con llm: true, anche se il worker risponde 503 per altro', async () => {
    assert.equal(await client(() => json(200, { llm: true })).isAvailable(), true);
    assert.equal(await client(() => json(503, { llm: true })).isAvailable(), true);
    assert.equal(await client(() => json(200, { llm: false })).isAvailable(), false);
    assert.equal(await client(() => new Response('<html>', { status: 200 })).isAvailable(), false);
    assert.equal(await client(() => { throw new Error('giù'); }).isAvailable(), false);
  });

  it('credito esaurito: messaggio che invita a scrivere a mano', async () => {
    const c = client(() => json(402, { code: 'AI_NO_CREDIT' }));
    await assert.rejects(c.generate({ system: 's', user: 'u' }), (e: unknown) => e instanceof AiGatewayError && e.code === 'AI_NO_CREDIT' && /a mano/.test(e.userMessage));
  });
});
