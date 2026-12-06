/**
 * Unico punto da cui il gioco parla con un modello (OpenRouter). Lo usano il Bibliotecario, il riassunto
 * delle scene e, tramite `/generate`, le funzioni editoriali di unified-backend: la chiave sta solo qui.
 *
 * Regola: l'AI c'è finché c'è credito. Senza chiave, con la chiave rifiutata, a credito finito (402) o con
 * OpenRouter irraggiungibile il servizio si dichiara non disponibile e chi chiama ripiega sul manuale.
 * Mai prompt né risposte nei log: i testi possono essere chat dei giocatori.
 */

const BASE_URL = 'https://openrouter.ai/api/v1';

export type LlmErrorCode = 'AI_NOT_CONFIGURED' | 'AI_NO_CREDIT' | 'AI_UNAVAILABLE' | 'AI_TIMEOUT' | 'AI_INVALID_RESPONSE';

export class LlmError extends Error {
  constructor(readonly code: LlmErrorCode, message: string, readonly status: number) {
    super(message);
  }
}

export interface LlmRequest {
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  /** JSON Schema: se c'è, la risposta è vincolata a quella forma. */
  schema?: Record<string, unknown>;
  /** Modello per questa sola richiesta (solo da codice interno: nessun endpoint lo accetta dal client). */
  model?: string;
}

export interface LlmResult {
  text: string;
  model: string;
  promptTokens: number;
  answerTokens: number;
  tokensUsed: number;
  ms: number;
  /** True se la generazione si è fermata per il tetto di token e non per fine naturale. */
  truncated: boolean;
}

export interface LlmStatus {
  ok: boolean;
  reason?: LlmErrorCode;
}

export interface OpenRouterOptions {
  apiKey: string | undefined;
  model: string;
  timeoutMs: number;
  /** Quanto vale un controllo della chiave andato bene / fallito. */
  okTtlMs: number;
  failTtlMs: number;
  /** Dopo un 402 l'AI resta spenta almeno così a lungo, poi si ricontrolla (ricarica senza riavvii). */
  noCreditCooldownMs: number;
  log: { info(message: string, meta?: unknown): void; warn(message: string, meta?: unknown): void; error(message: string, meta?: unknown): void };
  /** Sostituibili nei test. */
  fetchImpl?: typeof fetch;
  now?: () => number;
}

interface ChatResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  error?: { code?: number; message?: string };
}

export class OpenRouterClient {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private checked: { at: number; status: LlmStatus } | null = null;
  private inFlight: Promise<LlmStatus> | null = null;
  private noCreditUntil = 0;

  constructor(private readonly options: OpenRouterOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
  }

  get model(): string {
    return this.options.model;
  }

  /** Disponibilità senza consumare generazioni: legge lo stato della chiave, con cache. */
  async status(): Promise<LlmStatus> {
    if (!this.options.apiKey) return { ok: false, reason: 'AI_NOT_CONFIGURED' };
    if (this.now() < this.noCreditUntil) return { ok: false, reason: 'AI_NO_CREDIT' };
    const c = this.checked;
    if (c && this.now() - c.at < (c.status.ok ? this.options.okTtlMs : this.options.failTtlMs)) return c.status;
    this.inFlight ??= this.checkKey().finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  async generate(request: LlmRequest): Promise<LlmResult> {
    if (!this.options.apiKey) throw new LlmError('AI_NOT_CONFIGURED', 'AI non configurata', 503);
    if (this.now() < this.noCreditUntil) throw new LlmError('AI_NO_CREDIT', 'Credito AI esaurito', 402);

    const startedAt = this.now();
    let response: Response;
    let body: ChatResponse;
    try {
      response = await this.fetchImpl(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
        body: JSON.stringify({
          model: request.model ?? this.options.model,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.user },
          ],
          temperature: request.temperature,
          max_tokens: request.maxTokens,
          ...(request.schema ? { response_format: { type: 'json_schema', json_schema: { name: 'risposta', strict: true, schema: request.schema } } } : {}),
          // Solo fornitori che rispettano i parametri richiesti e che non conservano i testi.
          provider: { require_parameters: true, data_collection: 'deny' },
          reasoning: { exclude: true },
        }),
      });
      if (!response.ok) throw await this.httpError(response);
      body = (await response.json()) as ChatResponse;
    } catch (error: unknown) {
      if (error instanceof LlmError) throw error;
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      this.options.log.warn('OpenRouter: chiamata non riuscita', { reason: timedOut ? 'timeout' : 'rete' });
      throw timedOut ? new LlmError('AI_TIMEOUT', 'Il modello ha impiegato troppo tempo', 504) : new LlmError('AI_UNAVAILABLE', 'Modello non raggiungibile', 503);
    }

    // Alcuni errori arrivano con HTTP 200 e un oggetto `error`.
    if (body.error) {
      if (body.error.code === 402) throw this.markNoCredit();
      this.options.log.warn('OpenRouter: errore del fornitore', { code: body.error.code });
      throw new LlmError('AI_UNAVAILABLE', 'Modello non disponibile', 503);
    }

    const choice = body.choices?.[0];
    const text = choice?.message?.content?.trim() ?? '';
    if (!text) throw new LlmError('AI_INVALID_RESPONSE', 'Risposta vuota dal modello', 502);

    const result: LlmResult = {
      text,
      model: request.model ?? this.options.model,
      promptTokens: body.usage?.prompt_tokens ?? 0,
      answerTokens: body.usage?.completion_tokens ?? 0,
      tokensUsed: body.usage?.total_tokens ?? 0,
      ms: this.now() - startedAt,
      truncated: choice?.finish_reason === 'length',
    };
    this.options.log.info('OpenRouter: risposta generata', {
      model: result.model, ms: result.ms, promptTokens: result.promptTokens, answerTokens: result.answerTokens, truncated: result.truncated,
    });
    return result;
  }

  /** Risposta vincolata a uno schema, già interpretata. */
  async generateJson(request: LlmRequest & { schema: Record<string, unknown> }): Promise<LlmResult & { json: unknown }> {
    const result = await this.generate(request);
    const start = result.text.indexOf('{');
    const end = result.text.lastIndexOf('}');
    const raw = start >= 0 && end > start ? result.text.slice(start, end + 1) : result.text;
    try {
      return { ...result, json: JSON.parse(raw) };
    } catch {
      this.options.log.warn('OpenRouter: JSON non valido', { truncated: result.truncated, chars: result.text.length });
      throw new LlmError('AI_INVALID_RESPONSE', 'Risposta del modello non valida', 502);
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: `Bearer ${this.options.apiKey}`, ...extra };
  }

  private async httpError(response: Response): Promise<LlmError> {
    if (response.status === 402) return this.markNoCredit();
    this.options.log.warn('OpenRouter: richiesta rifiutata', { status: response.status });
    if (response.status === 401 || response.status === 403) {
      this.checked = { at: this.now(), status: { ok: false, reason: 'AI_UNAVAILABLE' } };
    }
    return new LlmError('AI_UNAVAILABLE', 'Modello non disponibile', 503);
  }

  private markNoCredit(): LlmError {
    if (this.now() >= this.noCreditUntil) this.options.log.error('OpenRouter: CREDITO ESAURITO (402). Funzioni AI spente fino alla ricarica.');
    this.noCreditUntil = this.now() + this.options.noCreditCooldownMs;
    this.checked = null;
    return new LlmError('AI_NO_CREDIT', 'Credito AI esaurito', 402);
  }

  private async checkKey(): Promise<LlmStatus> {
    let status: LlmStatus = { ok: false, reason: 'AI_UNAVAILABLE' };
    try {
      const response = await this.fetchImpl(`${BASE_URL}/key`, { headers: this.headers(), signal: AbortSignal.timeout(3000) });
      if (response.ok) {
        const body = (await response.json()) as { data?: { limit_remaining?: number | null } };
        if (body.data) {
          const remaining = body.data.limit_remaining;
          status = typeof remaining === 'number' && remaining <= 0 ? { ok: false, reason: 'AI_NO_CREDIT' } : { ok: true };
        }
      }
    } catch {
      // rete o risposta illeggibile: non disponibile
    }
    if (this.checked?.status.ok !== status.ok) {
      this.options.log.info(`OpenRouter ${status.ok ? 'disponibile' : 'non disponibile'}`, { reason: status.reason });
    }
    this.checked = { at: this.now(), status };
    return status;
  }
}
