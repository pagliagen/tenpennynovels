import { logger } from './logger';
import type { ChatMessage, GenerateOptions, Llm } from './ollama';

const BASE_URL = 'https://openrouter.ai/api/v1';
const REQUEST_TIMEOUT_MS = 3 * 60 * 1000;
const RETRIES = 2;

interface ChatResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  /** Chi ha risposto davvero: fornitori diversi, quantizzazioni diverse. */
  provider?: string;
  error?: { code?: number; message?: string };
}

/**
 * Il modello di chat su OpenRouter. Escono verso il fornitore i prompt (scheda del bot, storia della chat di prova, lore copiata):
 * `data_collection: 'deny'` esclude chi conserva i testi. Mai prompt né risposte nei log.
 */
export class OpenRouterClient implements Llm {
  /** false dopo il primo 404 «nessun fornitore»: quel modello non ha il parametro `reasoning` (i modelli senza ragionamento lo rifiutano). */
  private reasoningParam = true;

  constructor(private readonly apiKey: string, private readonly model: string, private readonly fetchImpl: typeof fetch = fetch) {}

  async generate(messages: ChatMessage[], opts: GenerateOptions): Promise<string> {
    return this.call(messages, opts);
  }

  async generateJson(messages: ChatMessage[], schema: object, opts: GenerateOptions): Promise<unknown> {
    const text = await this.call(messages, opts, schema);
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    return JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
  }

  private async call(messages: ChatMessage[], opts: GenerateOptions, schema?: object): Promise<string> {
    const startedAt = Date.now();
    let lastError = 'errore sconosciuto';
    for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * attempt));
      let response: Response;
      try {
        response = await this.fetchImpl(`${BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            model: this.model,
            messages,
            temperature: opts.temperature,
            top_p: 0.9,
            max_tokens: opts.numPredict,
            ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'risposta', strict: false, schema } } } : { repetition_penalty: 1.1 }),
            // Con lo schema servono fornitori che lo rispettano; per il testo libero i parametri non supportati si ignorano.
            provider: { require_parameters: !!schema, data_collection: 'deny' },
            ...(this.reasoningParam ? { reasoning: { exclude: true } } : {}),
          }),
        });
      } catch (error: unknown) {
        lastError = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError') ? 'timeout' : 'rete';
        continue;
      }
      if (response.status === 404 && this.reasoningParam) {
        const detail = await response.text();
        if (/no endpoints/i.test(detail)) { this.reasoningParam = false; logger.info('Il modello non accetta reasoning: riprovo senza', { model: this.model }); attempt -= 1; continue; }
        throw new Error(`OpenRouter 404: ${detail.slice(0, 200)}`);
      }
      if (response.status === 402) throw new Error('OpenRouter: credito esaurito (402)');
      if (response.status === 401 || response.status === 403) throw new Error(`OpenRouter: chiave rifiutata (${response.status})`);
      if (response.status === 429 || response.status >= 500) { lastError = `HTTP ${response.status}`; continue; }
      if (!response.ok) throw new Error(`OpenRouter ${response.status}: ${(await response.text()).slice(0, 200)}`);

      const body = (await response.json()) as ChatResponse;
      if (body.error) { lastError = `fornitore ${body.error.code ?? ''}`; if (body.error.code === 402) throw new Error('OpenRouter: credito esaurito (402)'); continue; }
      const text = body.choices?.[0]?.message?.content?.trim() ?? '';
      if (!text) { lastError = 'risposta vuota'; continue; }
      logger.info('OpenRouter risposta generata', {
        model: this.model, provider: body.provider, ms: Date.now() - startedAt, promptTokens: body.usage?.prompt_tokens, outputTokens: body.usage?.completion_tokens,
        truncated: body.choices?.[0]?.finish_reason === 'length',
      });
      return text;
    }
    throw new Error(`OpenRouter: non riuscito (${lastError})`);
  }
}

/** La chiave è valida e c'è credito? Serve a `/health`: mai la chiave né il testo di errore del fornitore. */
export async function checkOpenRouter(apiKey: string, timeoutMs = 3000): Promise<{ ok: boolean; reason?: string }> {
  try {
    const response = await fetch(`${BASE_URL}/key`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 401 || response.status === 403) return { ok: false, reason: 'chiave rifiutata' };
    if (!response.ok) return { ok: false, reason: `OpenRouter ${response.status}` };
    const body = (await response.json()) as { data?: { limit_remaining?: number | null } };
    const left = body.data?.limit_remaining;
    return typeof left === 'number' && left <= 0 ? { ok: false, reason: 'credito esaurito' } : { ok: true };
  } catch {
    return { ok: false, reason: 'OpenRouter non raggiungibile' };
  }
}
