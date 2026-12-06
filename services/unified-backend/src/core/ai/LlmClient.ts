import { logger } from '@shared/utils/logger';
import { AiGatewayError } from './AiError';

/**
 * Il modello (OpenRouter) visto dal gioco: passa da embeddings-worker, l'unico che ha la chiave.
 * La regola è una sola: l'AI c'è finché il worker la dichiara disponibile (chiave valida e credito);
 * altrimenti chi chiama lascia il campo da compilare a mano.
 */

export interface GenerateRequest {
  system: string;
  user: string;
  /** JSON Schema per l'output vincolato. */
  schema?: Record<string, unknown>;
  maxTokens?: number;
}

export interface GenerateResult {
  text?: string;
  json?: unknown;
  ms: number;
}

export interface LlmClientOptions {
  url: string;
  okTtlMs: number;
  failTtlMs: number;
  probeTimeoutMs: number;
  generateTimeoutMs: number;
  /** Sostituibili nei test. */
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class LlmClient {
  private snapshot: { at: number; ok: boolean } | null = null;
  private inFlight: Promise<boolean> | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly options: LlmClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
  }

  /** Fail-closed: worker giù, risposta strana o `llm` diverso da `true` = AI non disponibile. */
  async isAvailable(): Promise<boolean> {
    const s = this.snapshot;
    if (s && this.now() - s.at < (s.ok ? this.options.okTtlMs : this.options.failTtlMs)) return s.ok;
    this.inFlight ??= this.probe().finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  /** Dimentica l'ultimo controllo: la prossima richiesta ricontrolla. */
  invalidate(): void {
    this.snapshot = null;
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    return this.post<GenerateResult>('/generate', request);
  }

  /** POST al worker; gli errori diventano `AiGatewayError` con un messaggio leggibile. */
  async post<T>(path: string, body: unknown, timeoutMs: number = this.options.generateTimeoutMs): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(new URL(path, this.options.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      logger.warn('[AI] richiesta non riuscita', { path, reason: timedOut ? 'timeout' : 'rete' });
      this.invalidate();
      throw new AiGatewayError(timedOut ? 'Il servizio AI ha impiegato troppo tempo.' : 'Servizio AI non raggiungibile.', timedOut ? 504 : 503);
    }

    if (!response.ok) {
      const detail = (await response.json().catch(() => null)) as { code?: unknown } | null;
      const code = typeof detail?.code === 'string' ? detail.code : undefined;
      logger.warn('[AI] richiesta rifiutata', { path, status: response.status, code });
      this.invalidate();
      if (code === 'AI_NO_CREDIT') throw new AiGatewayError('Credito AI esaurito: scrivi il testo a mano.', 503, code);
      if (code === 'AI_TIMEOUT') throw new AiGatewayError('Il servizio AI ha impiegato troppo tempo.', 504, code);
      if (code === 'AI_INVALID_RESPONSE') throw new AiGatewayError('Risposta del servizio AI non valida.', 502, code);
      throw new AiGatewayError('Il servizio AI non è disponibile.', 503, code);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new AiGatewayError('Risposta del servizio AI non valida.', 502);
    }
  }

  private async probe(): Promise<boolean> {
    let ok = false;
    try {
      const response = await this.fetchImpl(new URL('/health', this.options.url), { signal: AbortSignal.timeout(this.options.probeTimeoutMs) });
      // Il worker risponde 503 se il solo motore di embedding è giù: conta il campo `llm`.
      ok = ((await response.json()) as { llm?: unknown }).llm === true;
    } catch {
      ok = false;
    }
    this.snapshot = { at: this.now(), ok };
    return ok;
  }
}
