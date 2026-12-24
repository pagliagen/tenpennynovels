/**
 * Centralized Configuration
 *
 * UNICO punto dove si legge process.env (pattern: unified-backend).
 * Tutti gli altri file importano da qui.
 */

const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  env: {
    isProduction,
    isDevelopment: !isProduction,
  },

  // Database connections (SENSITIVE - keep in process.env)
  database: {
    mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/tenpennynovels',
    redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  // Services (URLs non-sensitive)
  services: {
    qdrant: {
      url: process.env.QDRANT_URL || 'http://localhost:6333',
      // Opzionale: assente in locale (nessuna API key sul Qdrant di sviluppo).
      apiKey: process.env.QDRANT_API_KEY,
    },
    elasticsearch: {
      url: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
      indexPrefix: process.env.ELASTICSEARCH_INDEX_PREFIX || 'tenpennynovels',
      // Opzionali: assenti in locale (xpack.security disattivato in sviluppo).
      username: process.env.ELASTICSEARCH_USERNAME,
      password: process.env.ELASTICSEARCH_PASSWORD,
    },
    python: {
      path: process.env.PYTHON_PATH || 'python3',
    },
    // Modello (OpenRouter): Bibliotecario, riassunto delle scene e funzioni editoriali. Senza chiave l'AI
    // è spenta e tutto ripiega sul manuale.
    openrouter: {
      apiKey: process.env.OPENROUTER_API_KEY || undefined,
      model: process.env.OPENROUTER_MODEL || 'google/gemma-4-26b-a4b-it',
      // Deve stare sotto i timeout di chi chiama (30s sul proxy /admin dell'api-gateway).
      timeoutMs: Number.parseInt(process.env.OPENROUTER_TIMEOUT_MS || '25000', 10),
      okTtlMs: 60_000,
      failTtlMs: 30_000,
      noCreditCooldownMs: 5 * 60_000,
    },
  },

  // Giudice di pertinenza della ricerca (search/relevanceJudge.ts): un modello piccolo e veloce, diverso da quello del
  // Bibliotecario. Misurato su 14 domande; Gemma 26B come giudice è instabile, quindi non è il default.
  searchJudge: {
    model: process.env.SEARCH_JUDGE_MODEL || 'google/gemini-3.5-flash-lite',
    maxTokens: 120,
  },

  // Analisi AI dei personaggi in attesa (unified-backend `features/characterReview`). Misurato su 15 schede inventate
  // (`eval/run.ts` della feature): gemini-3.5-flash-lite trova 10/10 difetti con 0 falsi allarmi a ~1 s e ~0,0007 $.
  characterReview: {
    model: process.env.CHARACTER_REVIEW_MODEL || 'google/gemini-3.5-flash-lite',
    maxTokens: 2500,
  },

  // RAG "Bibliotecario" — budget di prompt e risposta (la lunghezza decide anche la spesa).
  qa: {
    maxAnswerTokens: Number.parseInt(process.env.QA_MAX_ANSWER_TOKENS || '250', 10),
    maxContextChars: Number.parseInt(process.env.QA_MAX_CONTEXT_CHARS || '12000', 10),
    maxChunkChars: Number.parseInt(process.env.QA_MAX_CHUNK_CHARS || '4000', 10),
    // Arricchimento progressivo (Bibliotecario): risposta più breve della
    // principale, è un'aggiunta puntuale non un altro paragrafo completo.
    maxEnrichmentTokens: Number.parseInt(process.env.QA_MAX_ENRICHMENT_TOKENS || '150', 10),
  },

  // HTTP server
  http: {
    port: Number.parseInt(process.env.HTTP_PORT || '5001', 10),
    // SECURITY: nel deploy bare-metal (PM2 su VPS) il default va a 127.0.0.1 via
    // HTTP_BIND_HOST (vedi ecosystem.config.js). In Docker Compose l'isolamento è
    // già garantito dalla rete bridge privata: bindare a 127.0.0.1 lì impedisce
    // a qualunque altro container (incluso unified-backend) di raggiungere il
    // servizio, perché il bind riguarda solo il network namespace del container.
    host: process.env.HTTP_BIND_HOST || '0.0.0.0',
    logLevel: (process.env.LOG_LEVEL || 'info') as 'debug' | 'info' | 'warn' | 'error',
  },

  // Embedding service constants
  embeddings: {
    // Cambiare modello rende inutilizzabili TUTTI i vettori salvati (Qdrant e `contentEmbedding` in Mongo):
    // lo rileva `embeddingMigration.ts` all'avvio e ricalcola tutto. Deve combaciare con il Dockerfile.
    // Dal 2026-12-12 e5-small (retrieval, 512 token) al posto di paraphrase-multilingual-MiniLM-L12-v2
    // (simmetrico, 128 token): misurato con `npm run question:eval` (r@1 su 57 domande 42% → 81%).
    model: process.env.EMBEDDING_MODEL || 'intfloat/multilingual-e5-small',
    dimensions: 384,
    cacheTTL: 3600, // 1 hour
    // Deve combaciare con MAX_TEXT_LENGTH in python/embedding_server.py:
    // oltre questa soglia il subprocess Python rifiuta il testo (nessun
    // troncamento). embedding-worker.ts spezza i chunk di sezione (H2/H3)
    // troppo lunghi PRIMA di arrivare qui, per non perdere contenuto.
    maxTextChars: Number.parseInt(process.env.EMBEDDING_MAX_TEXT_CHARS || '10000', 10),
  },

  // Moderation constants
  moderation: {
    model: 'hate-ita',
    configCacheTTL: 60000, // 1 minute
  },

  // Bull queue constants
  queue: {
    concurrency: 5,
    maxAttempts: 3,
    backoffDelay: 2000,
    keepCompleted: 100,
  },

  // Input validation limits (DoS prevention)
  validation: {
    maxTextLength: 50000, // 50KB
    maxSearchLimit: 100,
    minSearchScore: 0.0,
    maxSearchScore: 1.0,
    allowedDocumentTypes: ['ambientazione', 'regolamento', 'lore'] as const,
  },
};

export type DocumentType = typeof config.validation.allowedDocumentTypes[number];
