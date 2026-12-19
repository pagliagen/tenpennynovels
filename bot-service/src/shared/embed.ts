const TIMEOUT_MS = 2 * 60 * 1000;

/** Vettori da Ollama (`/api/embed`). Un lotto per volta: i testi sono pochi e lunghi. */
export class OllamaEmbedder {
  constructor(private readonly baseUrl: string, readonly model: string) {}

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const response = await fetch(new URL('/api/embed', this.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({ model: this.model, input: texts, keep_alive: '10m' }),
    });
    if (!response.ok) throw new Error(`Ollama embed ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const body = (await response.json()) as { embeddings?: number[][] };
    if (!Array.isArray(body.embeddings) || body.embeddings.length !== texts.length) throw new Error('Ollama embed: risposta inattesa');
    return body.embeddings;
  }
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}
