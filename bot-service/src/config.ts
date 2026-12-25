import 'dotenv/config';
import { z } from 'zod';

/** Host ammessi: il servizio gira solo su questa macchina. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalHost(host: string): boolean {
  return LOCAL_HOSTS.has(host.trim().toLowerCase());
}

/** Gli host di un URI Mongo (anche più d'uno, `mongodb://u:p@a:1,b:2/db`). */
export function mongoHosts(uri: string): string[] {
  const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i.exec(uri.trim());
  if (!m) return [];
  return m[1]!.split(',').map((h) => (h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0]!));
}

/** `mongodb+srv` e qualunque host non locale sono rifiutati: il servizio non esce da questa macchina. */
export function assertLocalMongoUri(uri: string, name: string): void {
  const hosts = mongoHosts(uri);
  if (/^mongodb\+srv:/i.test(uri) || hosts.length === 0 || !hosts.every(isLocalHost)) {
    throw new Error(`${name}: solo Mongo locale (localhost / 127.0.0.1)`);
  }
}

/** Impostazioni che si possono mostrare (log, sito). Separate dai segreti: così nessun valore da loggare passa da un oggetto che contiene le connessioni al database. */
const publicSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8790),
  HOST: z.string().default('127.0.0.1'),
  OLLAMA_URL: z.string().url().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().default('gemma4:12b'),
  EMBED_MODEL: z.string().default('bge-m3'),
  /** Chi genera le battute: Ollama (locale) o OpenRouter. Gli embedding restano sempre su Ollama. */
  LLM_PROVIDER: z.enum(['ollama', 'openrouter']).default('ollama'),
  OPENROUTER_MODEL: z.string().default('google/gemma-4-26b-a4b-it'),
  /** Un modello per passo, JSON: {"read":"qwen/…","judge":"mistralai/…"}. I passi non elencati usano OPENROUTER_MODEL. */
  OPENROUTER_STEP_MODELS: z.string().optional(),
});

export const LLM_STEPS = ['impression', 'read', 'appraisal', 'draft', 'judge', 'summary', 'memories'] as const;
const stepModelsSchema = z.partialRecord(z.enum(LLM_STEPS), z.string().min(3).max(100));

/** Le URI dei database possono contenere utente e password: mai nei log. */
const secretSchema = z.object({
  MONGODB_URI: z.string().min(1, 'MONGODB_URI mancante'),
  SOURCE_MONGODB_URI: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
});

export interface Config {
  port: number;
  host: string;
  mongoUri: string;
  ollamaUrl: string;
  provider: 'ollama' | 'openrouter';
  /** Modello di chat di default, del fornitore scelto. */
  model: string;
  /** Modello per passo (solo openrouter); assente = quello predefinito. */
  stepModels: Partial<Record<(typeof LLM_STEPS)[number], string>>;
  /** Solo con provider openrouter. Mai nei log né nel sito. */
  openrouterKey: string | null;
  embedModel: string;
  /** Assente = il bottone di aggiornamento è disattivato. */
  sourceUri: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const pub = publicSchema.parse({ PORT: env['PORT'], HOST: env['HOST'], OLLAMA_URL: env['OLLAMA_URL'], OLLAMA_MODEL: env['OLLAMA_MODEL'], EMBED_MODEL: env['EMBED_MODEL'], LLM_PROVIDER: env['LLM_PROVIDER'], OPENROUTER_MODEL: env['OPENROUTER_MODEL'], OPENROUTER_STEP_MODELS: env['OPENROUTER_STEP_MODELS'] });
  const stepModels = pub.LLM_PROVIDER === 'openrouter' && pub.OPENROUTER_STEP_MODELS?.trim() ? stepModelsSchema.parse(JSON.parse(pub.OPENROUTER_STEP_MODELS)) : {};
  const secret = secretSchema.parse({ MONGODB_URI: env['MONGODB_URI'], SOURCE_MONGODB_URI: env['SOURCE_MONGODB_URI'], OPENROUTER_API_KEY: env['OPENROUTER_API_KEY'] });
  const openrouterKey = secret.OPENROUTER_API_KEY?.trim() || null;
  if (pub.LLM_PROVIDER === 'openrouter' && !openrouterKey) throw new Error('LLM_PROVIDER=openrouter richiede OPENROUTER_API_KEY');
  if (!isLocalHost(pub.HOST)) throw new Error('HOST: il sito ascolta solo su loopback (127.0.0.1, localhost, ::1)');
  assertLocalMongoUri(secret.MONGODB_URI, 'MONGODB_URI');
  const sourceUri = secret.SOURCE_MONGODB_URI?.trim() || null;
  if (sourceUri) assertLocalMongoUri(sourceUri, 'SOURCE_MONGODB_URI');
  return { port: pub.PORT, host: pub.HOST, mongoUri: secret.MONGODB_URI, ollamaUrl: pub.OLLAMA_URL, provider: pub.LLM_PROVIDER, model: pub.LLM_PROVIDER === 'openrouter' ? pub.OPENROUTER_MODEL : pub.OLLAMA_MODEL, stepModels, openrouterKey, embedModel: pub.EMBED_MODEL, sourceUri };
}
