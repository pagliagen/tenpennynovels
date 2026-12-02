import { appConfig } from '@config/runtime';
import { AiGatewayClient, DEFAULT_AI_GATEWAY_OPTIONS } from './AiGatewayClient';
import { LlmClient } from './LlmClient';

export { AiGatewayClient } from './AiGatewayClient';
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

/** Il gateway AI di questo ambiente (da AI_GATEWAY_URL / AI_GATEWAY_SECRET): oggi serve solo ai bot. */
export const aiGateway = new AiGatewayClient({
  ...DEFAULT_AI_GATEWAY_OPTIONS,
  url: appConfig.ai.gatewayUrl,
  secret: appConfig.ai.gatewaySecret,
  okTtlMs: appConfig.ai.probeOkTtlMs,
  failTtlMs: appConfig.ai.probeFailTtlMs,
});
