import type { Config } from '../config';
import { OllamaClient, type Llm } from './ollama';
import { OpenRouterClient } from './openrouter';

/** Un client di chat per il fornitore scelto (`LLM_PROVIDER`). Gli embedding non passano da qui: restano su Ollama. */
export function createLlm(config: Config, model: string = config.model): Llm {
  return config.provider === 'openrouter' ? new OpenRouterClient(config.openrouterKey ?? '', model) : new OllamaClient(config.ollamaUrl, model);
}
