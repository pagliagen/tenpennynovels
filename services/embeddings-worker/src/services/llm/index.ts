import { config } from '../../config';
import { logger } from '../../utils/logger';
import { OpenRouterClient } from './OpenRouterClient';

export { OpenRouterClient, LlmError } from './OpenRouterClient';
export type { LlmRequest, LlmResult, LlmStatus } from './OpenRouterClient';

/** Il client di questo processo. */
export const llm = new OpenRouterClient({ ...config.services.openrouter, log: logger });
