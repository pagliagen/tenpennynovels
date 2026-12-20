import { appConfig } from '@config/runtime';
import { LlmClient } from './LlmClient';

export { AiGatewayError } from './AiError';
export { LlmClient } from './LlmClient';
export type { GenerateRequest, GenerateResult } from './LlmClient';

/** Nome con cui un manifest dichiara di aver bisogno del modello (`requiresAiService`). */
export const LLM_SERVICE = 'llm';

/** Il modello (OpenRouter), via embeddings-worker. */
export const llm = new LlmClient({
  url: appConfig.services.embeddingsUrl,
  okTtlMs: 60_000,
  failTtlMs: 15_000,
  probeTimeoutMs: 4_000,
  // Il worker ha 25s per il modello; il proxy /admin dell'api-gateway taglia a 30s.
  generateTimeoutMs: 28_000,
});
