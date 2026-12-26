import type { Config } from '../config';
import { OllamaClient, type Llm } from './ollama';
import { OpenRouterClient } from './openrouter';

/** Un client di chat per il fornitore scelto (`LLM_PROVIDER`). Gli embedding non passano da qui: restano su Ollama. */
export function createLlm(config: Config, model: string = config.model): Llm {
  return config.provider === 'openrouter' ? new OpenRouterClient(config.openrouterKey ?? '', model) : new OllamaClient(config.ollamaUrl, model);
}

/** Il client di un passo che ha un modello proprio (`OPENROUTER_STEP_MODELS`); `undefined` = vale il predefinito. */
export function stepLlmFactory(config: Config): (step: string) => Llm | undefined {
  const cache = new Map<string, Llm>();
  return (step) => {
    const model = (config.stepModels as Record<string, string | undefined>)[step];
    if (!model) return undefined;
    if (!cache.has(model)) cache.set(model, createLlm(config, model));
    return cache.get(model);
  };
}
