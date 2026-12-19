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
});

/** Le URI dei database possono contenere utente e password: mai nei log. */
const secretSchema = z.object({
  MONGODB_URI: z.string().min(1, 'MONGODB_URI mancante'),
  SOURCE_MONGODB_URI: z.string().optional(),
});

export interface Config {
  port: number;
  host: string;
  mongoUri: string;
  ollamaUrl: string;
  model: string;
  embedModel: string;
  /** Assente = il bottone di aggiornamento è disattivato. */
  sourceUri: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const pub = publicSchema.parse({ PORT: env['PORT'], HOST: env['HOST'], OLLAMA_URL: env['OLLAMA_URL'], OLLAMA_MODEL: env['OLLAMA_MODEL'], EMBED_MODEL: env['EMBED_MODEL'] });
  const secret = secretSchema.parse({ MONGODB_URI: env['MONGODB_URI'], SOURCE_MONGODB_URI: env['SOURCE_MONGODB_URI'] });
  if (!isLocalHost(pub.HOST)) throw new Error('HOST: il sito ascolta solo su loopback (127.0.0.1, localhost, ::1)');
  assertLocalMongoUri(secret.MONGODB_URI, 'MONGODB_URI');
  const sourceUri = secret.SOURCE_MONGODB_URI?.trim() || null;
  if (sourceUri) assertLocalMongoUri(sourceUri, 'SOURCE_MONGODB_URI');
  return { port: pub.PORT, host: pub.HOST, mongoUri: secret.MONGODB_URI, ollamaUrl: pub.OLLAMA_URL, model: pub.OLLAMA_MODEL, embedModel: pub.EMBED_MODEL, sourceUri };
}
