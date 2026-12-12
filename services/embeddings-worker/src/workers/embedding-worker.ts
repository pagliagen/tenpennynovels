/**
 * Embedding Worker with BullMQ
 *
 * Subscribes to Redis events and processes embeddings asynchronously
 * with retry queue, caching, and concurrency control
 */

import type { RedisClientType } from 'redis';
import { createClient } from 'redis';
import mongoose from 'mongoose';
import { Queue, Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import crypto from 'crypto';
import { QdrantClient } from '@qdrant/js-client-rest';
import { Client as ElasticsearchClient } from '@elastic/elasticsearch';
import {
  REDIS_CHANNELS,
  DocumentEmbeddingEvent,
  DocumentChunkEmbeddingEvent,
  ChatEmbeddingEvent,
  ForumPostEmbeddingEvent,
  OnGameMessageModerationEvent,
  OffGameMessageModerationEvent,
  DeleteEmbeddingEvent,
  EmbeddingEvent,
  isDocumentEmbeddingEvent,
  isDocumentChunkEmbeddingEvent,
  isChatEmbeddingEvent,
  isForumPostEmbeddingEvent,
  isOnGameMessageModerationEvent,
  isOffGameMessageModerationEvent,
  isDeleteEmbeddingEvent
} from '../types/events';
import { PythonEmbeddingService, ModerationResult } from '../services/PythonEmbeddingService';
import { DLQService } from '../services/DLQService';
import { ensureDocumentChunkIndex } from '../search/documentChunkIndex';
import { chatText, forumPostText, INDEXED_DOCUMENT_TYPES, newDocumentEventId, planMigration } from './embeddingMigration';
import { parseChunks, ParsedChunk, ChunkPiece, splitIntoPieces, splitOversizedChunk } from '../utils/ChunkParser';
import { config } from '../config';
import { logger } from '../utils/logger';
import {
  validateDocumentEvent,
  validateChatEvent,
} from '../utils/validation';

// Lock Redis per documentId: v. handleDocumentEvent per il perché.
/**
 * Layout dei vettori di un documento, scritto su ogni riga di `documentchunks`: 1 = un punto Qdrant per pezzo
 * (vedi VECTOR_PIECE_CHARS). Chi legge righe senza questo campo ha vettori vecchi (uno per sezione).
 */
export const VECTOR_LAYOUT = 1;

interface VectorPiece {
  embedding: number[];
  /** Offset del pezzo nel testo della sezione (`end` escluso). */
  start: number;
  end: number;
}

const DOCUMENT_LOCK_TTL_MS = 60_000; // margine ampio: un documento con molte sezioni non in cache può richiedere diversi secondi
const DOCUMENT_LOCK_MAX_WAIT_MS = 30_000; // entro la finestra di retry di BullMQ (3 tentativi, backoff da 2s)
const DOCUMENT_LOCK_POLL_INTERVAL_MS = 250;

export class EmbeddingWorker {
  private subscriber: any; // Redis subscriber
  private redis: any; // Redis client for caching
  private qdrant: QdrantClient; // Qdrant vector DB client
  private elasticsearch: ElasticsearchClient; // ElasticSearch full-text search client
  private queue: Queue;
  private worker: Worker;
  private pythonService: PythonEmbeddingService; // Python subprocess for embeddings
  private isRunning: boolean = false;

  private moderationConfigCache: { enabled: boolean; threshold: number } | null = null;
  private moderationConfigCacheTime: number = 0;

  constructor(redisSubscriber: any, pythonService: PythonEmbeddingService) {
    this.subscriber = redisSubscriber;
    this.pythonService = pythonService;

    // ✅ Initialize Qdrant client
    this.qdrant = new QdrantClient({
      url: config.services.qdrant.url,
      apiKey: config.services.qdrant.apiKey,
    });

    // ✅ Initialize ElasticSearch client (v8 client for ES 8.x)
    this.elasticsearch = new ElasticsearchClient({
      node: config.services.elasticsearch.url,
      auth: config.services.elasticsearch.username
        ? { username: config.services.elasticsearch.username, password: config.services.elasticsearch.password! }
        : undefined,
    });

    // ✅ BullMQ requires a dedicated ioredis connection with maxRetriesPerRequest: null
    const connection = new IORedis(config.database.redisUrl, {
      maxRetriesPerRequest: null
    });

    // ✅ BullMQ queue with retry
    this.queue = new Queue('embeddings', {
      connection,
      defaultJobOptions: {
        attempts: config.queue.maxAttempts,
        backoff: {
          type: 'exponential',
          delay: config.queue.backoffDelay
        },
        removeOnComplete: { count: config.queue.keepCompleted },
        removeOnFail: false    // DON'T auto-remove failed jobs - use DLQ
      }
    });

    this.worker = new Worker(
      'embeddings',
      async (job) => this.processEmbedding(job.data),
      // parte in start(), dopo la migrazione dell'indice
      { connection, concurrency: config.queue.concurrency, autorun: false }
    );

    // Worker event listeners
    this.worker.on('completed', (job) => {
      logger.info(`✅ Job ${job.id} completed`);
    });

    // Failed job handler → DLQ
    this.worker.on('failed', async (job: Job | undefined, err: Error) => {
      if (!job) {
        logger.error('❌ Job failed before it could be read:', err.message);
        return;
      }

      logger.error(`❌ Job ${job.id} failed after ${job.attemptsMade} attempts:`, err.message);

      if (job.attemptsMade >= config.queue.maxAttempts) {
        const eventType = this.detectEventType(job.data);
        const retryable = !this.isPermanentError(err);

        await DLQService.addFailedJob(
          job.id as string,
          eventType,
          job.data,
          err.message,
          job.attemptsMade,
          retryable
        );

        // Now safe to remove from the queue
        await job.remove();
      }
    });

    // Il client Redis di cache viene connesso in start() (operazione async,
    // fuori dal constructor — S7059).
  }

  /**
   * Initialize Redis cache client
   */
  private async initRedisCache(): Promise<void> {
    try {
      this.redis = createClient({ url: config.database.redisUrl });
      this.redis.on('error', (err: Error) => {
        logger.error('Redis Cache Error:', err);
      });
      await this.redis.connect();
      logger.info('✅ Redis cache client connected');
    } catch (error) {
      logger.error('❌ Redis cache initialization failed:', error);
    }
  }

  /**
   * Ensure Qdrant collections and ElasticSearch indices exist
   */
  private async loadDocumentTitles(documentIds: string[]): Promise<Map<string, string>> {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB connection not available');
    const ids = documentIds.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id));
    const documents = await db.collection('documents').find({ _id: { $in: ids } }, { projection: { title: 1 } }).toArray();
    return new Map(documents.map((d) => [d._id.toString(), String(d.title ?? '')]));
  }

  private async ensureCollections(): Promise<void> {
    try {
      logger.info('🔍 Checking Qdrant collections and ElasticSearch indices...');

      // ✅ Ensure Qdrant document_chunks collection
      const collections = await this.qdrant.getCollections();
      const hasDocumentChunks = collections.collections.some(c => c.name === 'document_chunks');
      const hasDocuments = collections.collections.some(c => c.name === 'documents');

      if (!hasDocumentChunks) {
        logger.info('📦 Creating Qdrant collection: document_chunks');
        await this.qdrant.createCollection('document_chunks', {
          vectors: {
            size: config.embeddings.dimensions,
            distance: 'Cosine'
          }
        });
      }

      // Indici sui campi con cui si filtra (cancellazione dei pezzi, ricerca per tipo): senza indice Qdrant
      // scorre tutti i punti. Idempotente.
      for (const [field, schema] of [['chunkId', 'keyword'], ['documentId', 'keyword'], ['documentType', 'keyword'], ['pieceIndex', 'integer']] as const) {
        await this.qdrant.createPayloadIndex('document_chunks', { field_name: field, field_schema: schema, wait: true });
      }

      if (!hasDocuments) {
        logger.info('📦 Creating Qdrant collection: documents');
        await this.qdrant.createCollection('documents', {
          vectors: {
            size: 384,
            distance: 'Cosine'
          }
        });
      }

      const hasForumPosts = collections.collections.some(c => c.name === 'forum_posts');
      if (!hasForumPosts) {
        logger.info('📦 Creating Qdrant collection: forum_posts');
        await this.qdrant.createCollection('forum_posts', {
          vectors: {
            size: 384,
            distance: 'Cosine'
          }
        });
      }

      const hasChatMessages = collections.collections.some(c => c.name === 'chat_messages');
      if (!hasChatMessages) {
        logger.info('📦 Creating Qdrant collection: chat_messages');
        await this.qdrant.createCollection('chat_messages', {
          vectors: {
            size: 384,
            distance: 'Cosine'
          }
        });
      }

      // ✅ Ensure ElasticSearch document_chunks index (creazione o migrazione)
      await ensureDocumentChunkIndex(this.elasticsearch, (ids) => this.loadDocumentTitles(ids));

      const forumIndexExists = await this.elasticsearch.indices.exists({
        index: `${config.services.elasticsearch.indexPrefix}_forum_posts`
      });

      if (!forumIndexExists) {
        logger.info(`📦 Creating ElasticSearch index: ${config.services.elasticsearch.indexPrefix}_forum_posts`);
        await this.elasticsearch.indices.create({
          index: `${config.services.elasticsearch.indexPrefix}_forum_posts`,
          body: {
            settings: {
              analysis: {
                analyzer: {
                  italian: {
                    type: 'standard'
                  }
                }
              }
            },
            mappings: {
              properties: {
                postId: { type: 'keyword' },
                topicSlug: { type: 'keyword' },
                discussionSlug: { type: 'keyword' },
                authorCharacterId: { type: 'keyword' },
                authorCharacterName: { type: 'text' },
                content: { type: 'text', analyzer: 'italian' },
                createdAt: { type: 'date' }
              }
            }
          }
        });
      }

      const chatIndexExists = await this.elasticsearch.indices.exists({
        index: `${config.services.elasticsearch.indexPrefix}_chat_messages`
      });

      if (!chatIndexExists) {
        logger.info(`📦 Creating ElasticSearch index: ${config.services.elasticsearch.indexPrefix}_chat_messages`);
        await this.elasticsearch.indices.create({
          index: `${config.services.elasticsearch.indexPrefix}_chat_messages`,
          body: {
            settings: {
              analysis: {
                analyzer: {
                  italian: {
                    type: 'standard'
                  }
                }
              }
            },
            mappings: {
              properties: {
                chatId: { type: 'keyword' },
                locationId: { type: 'keyword' },
                characterId: { type: 'keyword' },
                characterName: { type: 'text' },
                content: { type: 'text', analyzer: 'italian' },
                timestamp: { type: 'date' },
                actionType: { type: 'keyword' },
                visibility: { type: 'keyword' }
              }
            }
          }
        });
      }

      logger.info('✅ Collections and indices ready');

    } catch (error) {
      logger.error('❌ Failed to ensure collections:', error);
      throw error;
    }
  }

  /**
   * Start listening to embedding events
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('⚠️  Worker already running');
      return;
    }

    logger.info('🚀 Starting Embedding Worker with BullMQ...');

    // Connetti il client Redis di cache prima di processare
    await this.initRedisCache();

    // ✅ Ensure collections exist before processing
    await this.ensureCollections();

    void this.worker.run().catch((error) => logger.error('❌ Worker BullMQ terminato:', error));

    this.isRunning = true;

    // Subscribe to all embedding channels
    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_DOCUMENT_CREATED,
      (message: string) => {
        const event = JSON.parse(message);
        // ✅ Add to queue instead of processing immediately
        this.queue.add('embedding-event', event, {
          jobId: `doc-${event.documentId}-${Date.now()}` // Unique job ID
        });
        logger.info(`📄 Queued document embedding: ${event.title}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_DOCUMENT_UPDATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `doc-upd-${event.documentId}-${Date.now()}`
        });
        logger.info(`📄 Queued document update: ${event.title}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_DOCUMENT_CHUNK_CREATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `chunk-${event.chunkId}-${Date.now()}`
        });
        logger.info(`📑 Queued document chunk: ${event.title} (#${event.slug})`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_DOCUMENT_DELETED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `doc-del-${event.entityId}-${Date.now()}`
        });
        logger.info(`🗑️  Queued document deletion: ${event.entityId}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_CHAT_CREATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', { ...event, _source: 'created' }, {
          jobId: `action-${event.chatId}-${Date.now()}`
        });
        logger.info(`🎭 Queued chat: ${event.characterName}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_CHAT_UPDATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', { ...event, _source: 'updated' }, {
          jobId: `action-upd-${event.chatId}-${Date.now()}`
        });
        logger.info(`🎭 Queued chat update: ${event.characterName}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_CHAT_DELETED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `action-del-${event.entityId}-${Date.now()}`
        });
        logger.info(`🗑️  Queued chat deletion: ${event.entityId}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_FORUM_POST_CREATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', { ...event, _source: 'created' }, {
          jobId: `forum-${event.postId}-${Date.now()}`
        });
        logger.info(`💬 Queued forum post: ${event.authorCharacterName}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_FORUM_POST_UPDATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', { ...event, _source: 'updated' }, {
          jobId: `forum-upd-${event.postId}-${Date.now()}`
        });
        logger.info(`💬 Queued forum post update: ${event.authorCharacterName}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_FORUM_POST_DELETED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `forum-del-${event.entityId}-${Date.now()}`
        });
        logger.info(`🗑️  Queued forum post deletion: ${event.entityId}`);
      }
    );

    // Mail moderation subscriptions
    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_ONGAME_MESSAGE_CREATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `ongame-mod-${event.messageId}-${Date.now()}`
        });
        logger.info(`📧 Queued OnGame message moderation: ${event.subject}`);
      }
    );

    await this.subscriber.subscribe(
      REDIS_CHANNELS.EMBEDDING_OFFGAME_MESSAGE_CREATED,
      (message: string) => {
        const event = JSON.parse(message);
        this.queue.add('embedding-event', event, {
          jobId: `offgame-mod-${event.messageId}-${Date.now()}`
        });
        logger.info(`💬 Queued OffGame message moderation: ${event.messageId}`);
      }
    );

    logger.info(`✅ Embedding Worker started with concurrency ${config.queue.concurrency}`);
    logger.info(`   Listening to channels:`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_DOCUMENT_CREATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_DOCUMENT_UPDATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_DOCUMENT_DELETED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_DOCUMENT_CHUNK_CREATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_CHAT_CREATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_CHAT_UPDATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_CHAT_DELETED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_FORUM_POST_CREATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_FORUM_POST_UPDATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_FORUM_POST_DELETED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_ONGAME_MESSAGE_CREATED}`);
    logger.info(`   - ${REDIS_CHANNELS.EMBEDDING_OFFGAME_MESSAGE_CREATED}`);

    // In background: non deve ritardare l'avvio (la ricerca per parola funziona subito)
    void this.migrateEmbeddingsIfNeeded().catch((error) => logger.error('❌ Migrazione dei vettori fallita (si riprova al prossimo avvio):', error));
  }

  /**
   * Se il modello (o il layout dei vettori) è cambiato rispetto a quanto salvato, ricalcola tutto.
   * Vedi embeddingMigration.ts per il perché e per cosa si rifà.
   */
  private async migrateEmbeddingsIfNeeded(): Promise<void> {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB connection not available');
    const wanted = { model: config.embeddings.model, layout: VECTOR_LAYOUT };
    const stateCollection = db.collection<{ _id: string } & Record<string, unknown>>('embedding_state');
    const saved = await stateCollection.findOne({ _id: 'embeddings' });
    if (planMigration(saved as Partial<typeof wanted> | null, wanted) === 'none') return;

    logger.info(`🔁 Migrazione dei vettori: ${saved ? `${String(saved.model)} (layout ${String(saved.layout)})` : 'nessuno stato salvato'} → ${wanted.model} (layout ${wanted.layout})`);

    // 1. Documenti: collection vuota e tutti i documenti pubblici riaccodati. Prima si svuota, poi si accoda.
    for (const name of ['document_chunks', 'documents']) {
      await this.qdrant.deleteCollection(name);
    }
    await this.ensureCollections();

    const documents = await db.collection('documents')
      .find({ type: { $in: INDEXED_DOCUMENT_TYPES }, deletedAt: null })
      .toArray();
    for (const doc of documents) {
      await this.queue.add('embedding-event', {
        eventId: newDocumentEventId(),
        timestamp: new Date(),
        documentId: doc._id.toString(),
        title: doc.title,
        content: doc.content || '',
        contentDelta: doc.contentDelta,
        type: doc.type
      }, { jobId: `reindex-${doc._id.toString()}-${wanted.layout}-${Date.now()}` });
    }
    logger.info(`   📄 ${documents.length} documenti riaccodati`);

    // 2. Forum e chat: vettore ricalcolato sul posto
    const forum = await this.reembedForumPosts();
    const chats = await this.reembedChatMessages();
    logger.info(`   💬 ${forum} post del forum e ${chats} messaggi di chat ricalcolati`);

    await stateCollection.updateOne({ _id: 'embeddings' }, { $set: { ...wanted, migratedAt: new Date() } }, { upsert: true });
    logger.info('✅ Migrazione dei vettori completata (i documenti si rigenerano in coda)');
  }

  /** Punti di una collection Qdrant, con il loro payload, a pagine. */
  private async *scrollPoints(collection: string): AsyncGenerator<{ id: string | number; payload: Record<string, unknown> }> {
    let offset: string | number | Record<string, unknown> | null | undefined;
    do {
      const page = await this.qdrant.scroll(collection, { limit: 100, with_payload: true, with_vector: false, ...(offset ? { offset } : {}) });
      for (const point of page.points) yield { id: point.id, payload: (point.payload ?? {}) as Record<string, unknown> };
      offset = page.next_page_offset as typeof offset;
    } while (offset);
  }

  private async reembedForumPosts(): Promise<number> {
    const db = mongoose.connection.db;
    if (!db) return 0;
    let count = 0;
    for await (const point of this.scrollPoints('forum_posts')) {
      const postId = String(point.payload.postId ?? '');
      const post = mongoose.isValidObjectId(postId)
        ? await db.collection('forum_posts').findOne({ _id: new mongoose.Types.ObjectId(postId) }, { projection: { content: 1 } })
        : null;
      if (!post) {
        await this.qdrant.delete('forum_posts', { wait: true, points: [point.id] });
        continue;
      }
      const text = forumPostText({
        authorCharacterName: String(point.payload.authorCharacterName ?? ''),
        topicSlug: String(point.payload.topicSlug ?? ''),
        discussionSlug: String(point.payload.discussionSlug ?? ''),
        content: String(post.content ?? '')
      });
      const embedding = await this.embedWithCache(text);
      if (!embedding) continue;
      await this.qdrant.upsert('forum_posts', { wait: true, points: [{ id: point.id, vector: embedding, payload: point.payload }] });
      count++;
    }
    return count;
  }

  private async reembedChatMessages(): Promise<number> {
    const db = mongoose.connection.db;
    if (!db) return 0;
    let count = 0;
    for await (const point of this.scrollPoints('chat_messages')) {
      const chatId = String(point.payload.chatId ?? '');
      const chat = mongoose.isValidObjectId(chatId)
        ? await db.collection('chats').findOne({ _id: new mongoose.Types.ObjectId(chatId) }, { projection: { content: 1, characterName: 1, locationName: 1 } })
        : null;
      if (!chat) {
        await this.qdrant.delete('chat_messages', { wait: true, points: [point.id] });
        continue;
      }
      const embedding = await this.embedWithCache(chatText({
        characterName: String(chat.characterName ?? ''),
        locationName: String(chat.locationName ?? ''),
        content: String(chat.content ?? '')
      }));
      if (!embedding) continue;
      await this.qdrant.upsert('chat_messages', { wait: true, points: [{ id: point.id, vector: embedding, payload: point.payload }] });
      await db.collection('chats').updateOne(
        { _id: chat._id },
        { $set: { contentEmbedding: embedding, embeddingModel: config.embeddings.model, embeddingGeneratedAt: new Date() } }
      );
      count++;
    }
    return count;
  }

  /**
   * Stop listening to events and close queue
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    logger.info('🛑 Stopping Embedding Worker...');
    await this.subscriber.unsubscribe();
    await this.worker.close();
    await this.queue.close();
    if (this.redis) {
      await this.redis.disconnect();
    }
    this.isRunning = false;
    logger.info('✅ Embedding Worker stopped');
  }

  /**
   * Process embedding event (called by BullMQ worker)
   */
  private async processEmbedding(event: EmbeddingEvent): Promise<void> {
    if (isDeleteEmbeddingEvent(event)) {
      await this.handleDeleteEvent(event);
    } else if (isForumPostEmbeddingEvent(event)) {
      await this.handleForumPostEvent(event as ForumPostEmbeddingEvent);
    } else if (isDocumentEmbeddingEvent(event)) {
      await this.handleDocumentEvent(event);
    } else if (isDocumentChunkEmbeddingEvent(event)) {
      await this.handleDocumentChunkEvent(event);
    } else if (isChatEmbeddingEvent(event)) {
      await this.handleChatEvent(event);
    } else if (isOnGameMessageModerationEvent(event)) {
      await this.handleOnGameMessageModeration(event);
    } else if (isOffGameMessageModerationEvent(event)) {
      await this.handleOffGameMessageModeration(event);
    }
  }

  /**
   * Hash content for cache key. SHA-256 (non MD5): non è un contesto di
   * sicurezza — è solo una chiave Redis — ma evita il finding S4790 e il
   * costo è irrilevante rispetto all'embedding.
   */
  /** Embedding di un testo da indicizzare, con la cache Redis (chiave legata al modello). */
  private async embedWithCache(text: string): Promise<number[] | null> {
    const cacheKey = this.embeddingCacheKey(text);
    if (this.redis) {
      const cached = await this.redis.get(cacheKey);
      if (cached) return JSON.parse(cached) as number[];
    }
    const embedding = await this.generateEmbedding(text);
    if (embedding && this.redis) {
      await this.redis.setEx(cacheKey, config.embeddings.cacheTTL, JSON.stringify(embedding));
    }
    return embedding;
  }

  /** La chiave contiene il modello: con un modello diverso una vecchia voce in cache darebbe un vettore dello spazio sbagliato. */
  private embeddingCacheKey(text: string): string {
    return `embedding:${config.embeddings.model.split('/').pop()}:${this.hashContent(text)}`;
  }

  private hashContent(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  /**
   * Convert MongoDB ObjectId to UUID format for Qdrant
   * Qdrant requires UUID or unsigned integer IDs
   */
  private objectIdToUUID(objectId: string): string {
    // Convert MongoDB ObjectId (24 hex chars) to UUID format (32 hex chars with dashes)
    // Format: 8-4-4-4-12 hex digits
    const hex = objectId.padEnd(32, '0'); // Pad to 32 chars
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
  }

  /**
   * UUID deterministico da una stringa arbitraria (MD5 produce esattamente 32
   * hex, la stessa lunghezza richiesta dal formato dash-separato di
   * objectIdToUUID sopra). Usato per i point ID dei chunk documento: stesso
   * input (documentId+slug+splitIndex) → stesso point ID, quindi un
   * re-embed/retry fa upsert sul punto esistente invece di crearne uno nuovo
   * — a differenza di crypto.randomUUID() (usato altrove in questo file per
   * eventi che non vengono mai ri-processati sullo stesso ID, es. chat/forum),
   * che qui produrrebbe un punto orfano ad ogni tentativo.
   */
  private stableUUID(input: string): string {
    const hex = crypto.createHash('md5').update(input).digest('hex');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
  }

  /**
   * Handle document embedding event
   *
   * Il jobId include `Date.now()` (v. subscribe in `start()`), quindi due
   * save ravvicinati sullo stesso documento (autosave!) finiscono in due job
   * BullMQ distinti, potenzialmente eseguiti in concorrenza sui 5 worker
   * slot. Senza serializzazione, due job concorrenti sullo stesso
   * documentId possono: (a) far vincere una race sull'upsert non atomico in
   * `saveDocumentChunk` (nessun indice unico su documentId+slug+splitIndex),
   * creando righe duplicate; (b) farsi cancellare a vicenda i chunk appena
   * scritti via `pruneStaleChunks`, basata sullo snapshot di currentChunkKeys
   * dell'ALTRO job. Un lock Redis per documentId elimina entrambe le classi
   * di bug processando un documento alla volta, in ordine di acquisizione
   * (non necessariamente l'ordine di invio - accettabile: l'ultimo save
   * vince comunque sul contenuto, qui si serializza solo il chunking).
   */
  private async handleDocumentEvent(event: DocumentEmbeddingEvent): Promise<void> {
    const lockToken = crypto.randomUUID();
    const locked = await this.acquireDocumentLock(event.documentId, lockToken);
    if (!locked) {
      // Un altro job sta ancora processando lo stesso documento oltre il
      // tempo massimo di attesa: non è un errore del contenuto, va solo
      // ritentato (stesso meccanismo di retry usato sotto per gli altri
      // errori di questa funzione).
      throw new Error(`Timeout in attesa del lock di embedding per il documento ${event.documentId} (un altro job lo sta ancora processando)`);
    }

    try {
      await this.processDocumentEvent(event);
    } finally {
      await this.releaseDocumentLock(event.documentId, lockToken);
    }
  }

  /**
   * Acquisisce il lock per `documentId`, attendendo con polling fino a
   * `DOCUMENT_LOCK_MAX_WAIT_MS` se già occupato da un altro job. Se il
   * client Redis di cache non è disponibile (v. `initRedisCache`), non
   * blocca il job: nessuna serializzazione, ma non peggio del comportamento
   * precedente all'introduzione del lock.
   */
  private async acquireDocumentLock(documentId: string, token: string): Promise<boolean> {
    if (!this.redis) return true;

    const lockKey = `lock:document-embedding:${documentId}`;
    const deadline = Date.now() + DOCUMENT_LOCK_MAX_WAIT_MS;

    while (Date.now() < deadline) {
      const acquired = await this.redis.set(lockKey, token, { NX: true, PX: DOCUMENT_LOCK_TTL_MS });
      if (acquired) return true;
      await new Promise((resolve) => setTimeout(resolve, DOCUMENT_LOCK_POLL_INTERVAL_MS));
    }

    return false;
  }

  /**
   * Rilascia il lock solo se è ancora il nostro (token invariato): se nel
   * frattempo è scaduto per TTL ed è stato riacquisito da un altro job,
   * cancellarlo comunque libererebbe IL SUO lock, riaprendo la stessa race
   * che il lock dovrebbe impedire.
   */
  private async releaseDocumentLock(documentId: string, token: string): Promise<void> {
    if (!this.redis) return;

    const lockKey = `lock:document-embedding:${documentId}`;
    try {
      await this.redis.eval(
        'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end',
        { keys: [lockKey], arguments: [token] }
      );
    } catch (err) {
      logger.error(`❌ Impossibile rilasciare il lock di embedding per il documento ${documentId}:`, err);
    }
  }

  private async processDocumentEvent(event: DocumentEmbeddingEvent): Promise<void> {
    try {
      logger.info(`📄 Processing document: ${event.title} (${event.documentId})`);

      // ✅ Parse contentDelta to extract chunks
      if (!event.contentDelta) {
        logger.warn(`⚠️  No contentDelta provided for ${event.title}, skipping chunking`);
        return;
      }

      const chunks: ParsedChunk[] = parseChunks(event.contentDelta);
      logger.info(`   📑 Extracted ${chunks.length} chunks from document`);

      if (chunks.length === 0) {
        logger.warn(`⚠️  No chunks extracted from ${event.title}`);
        return;
      }

      // Spezza le sezioni troppo lunghe per il subprocess Python (vedi
      // config.embeddings.maxTextChars) PRIMA di generare l'embedding: senza
      // questo il chunk viene rifiutato in blocco e finisce in DLQ dopo 3
      // retry, perdendo l'intera sezione dalla ricerca. Il budget sottrae
      // title+heading+separatori, che fanno parte del testo effettivamente
      // mandato al Python (vedi chunkText sotto).
      const pieces: ChunkPiece[] = chunks.flatMap((chunk) => {
        const overhead = event.title.length + chunk.heading.length + 3; // "\n" + "\n\n"
        const maxContentChars = Math.max(500, config.embeddings.maxTextChars - overhead - 100);
        return splitOversizedChunk(chunk, maxContentChars);
      });
      if (pieces.length > chunks.length) {
        logger.info(`   ✂️  ${chunks.length} sezioni espanse in ${pieces.length} pezzi (split per lunghezza)`);
      }

      // ✅ Process each piece: generate embedding + save to DB/Qdrant/ElasticSearch
      let processedChunks = 0;
      const errors: Error[] = [];
      const currentChunkKeys = new Set<string>();

      for (const chunk of pieces) {
        try {
          // Il vettore non è uno solo per sezione: la sezione si spezza in pezzi piccoli (paragrafi) e ognuno
          // ha il suo punto in Qdrant, così ogni parte del testo è raggiungibile (vedi VECTOR_PIECE_CHARS).
          // Mongo ed Elasticsearch restano a livello di sezione.
          const vectorPieces: VectorPiece[] = [];
          for (const textPiece of splitIntoPieces(chunk.content)) {
            const pieceText = `${event.title}\n${chunk.heading}\n\n${textPiece.text}`;
            const embedding = await this.embedWithCache(pieceText);
            if (!embedding) {
              errors.push(new Error(`Failed to generate embedding for chunk: ${chunk.heading}`));
              logger.error(`   ❌ Failed to generate embedding for chunk: ${chunk.heading}`);
              continue;
            }
            vectorPieces.push({ embedding, start: textPiece.start, end: textPiece.end });
          }
          if (vectorPieces.length === 0) {
            // Sezione senza testo (solo intestazione): resta cercabile per parola, nessun punto vettoriale
            logger.warn(`   ⚠️  Sezione senza testo da vettorizzare: ${chunk.heading}`);
          }

          // Save chunk to MongoDB + Qdrant + ElasticSearch
          await this.saveDocumentChunk(event.documentId, event.title, chunk, vectorPieces, event.type, chunk.splitIndex, chunk.splitTotal);
          currentChunkKeys.add(`${event.documentId}:${chunk.slug}:${chunk.splitIndex}`);
          processedChunks++;

        } catch (chunkError) {
          logger.error(`   ❌ Error processing chunk "${chunk.heading}" (split ${chunk.splitIndex + 1}/${chunk.splitTotal}):`, chunkError);
          errors.push(chunkError as Error);
        }
      }

      // If ANY chunk failed, throw error to trigger BullMQ retry
      if (errors.length > 0) {
        throw new Error(`Failed to process ${errors.length}/${pieces.length} chunks. First error: ${errors[0].message}`);
      }

      // Tutte le sezioni correnti sono state salvate con successo: qualunque
      // chunk esistente per questo documentId con chiave (slug, splitIndex)
      // non presente in currentChunkKeys appartiene a una sezione rinominata
      // o rimossa nell'ultima modifica e va ripulito, altrimenti resta
      // orfano (visibile in ricerca) finché non arriva un delete esplicito
      // sull'intero documento.
      await this.pruneStaleChunks(event.documentId, currentChunkKeys);

      logger.info(`✅ Document chunked and embedded: ${event.title} (${processedChunks}/${pieces.length} chunks)`);

    } catch (error) {
      logger.error('❌ Error processing document embedding event:', error);
      throw error; // Re-throw to trigger BullMQ retry
    }
  }

  /**
   * Handle document chunk embedding event
   */
  private async handleDocumentChunkEvent(event: DocumentChunkEmbeddingEvent): Promise<void> {
    try {
      logger.info(`📑 Processing document chunk embedding: ${event.title} (#${event.slug})`);

      const text = `${event.title}\n\n${event.content}`;

      // ✅ Check cache first
      const cacheKey = this.embeddingCacheKey(text);
      if (this.redis) {
        const cached = await this.redis.get(cacheKey);
        if (cached) {
          const embedding = JSON.parse(cached);
          await this.saveDocumentChunkEmbedding(event, embedding);
          logger.info(`✅ Chunk embedding from cache: ${event.title}`);
          return;
        }
      }

      // ✅ Generate embedding
      const embedding = await this.generateEmbedding(text);

      if (!embedding) {
        throw new Error(`Failed to generate embedding for chunk ${event.chunkId}`);
      }

      // ✅ Cache for 1 hour
      if (this.redis) {
        await this.redis.setEx(cacheKey, config.embeddings.cacheTTL, JSON.stringify(embedding));
      }

      // ✅ Save to DB + Qdrant
      await this.saveDocumentChunkEmbedding(event, embedding);

      logger.info(`✅ Chunk embedding saved: ${event.title} (#${event.slug})`);

    } catch (error) {
      logger.error('❌ Error processing chunk embedding event:', error);
      throw error; // Re-throw to trigger BullMQ retry
    }
  }

  /**
   * Handle chat embedding event (embedding + optional moderation)
   */
  private async handleChatEvent(event: ChatEmbeddingEvent): Promise<void> {
    try {
      logger.info(`🎭 Processing chat embedding: ${event.chatId}`);

      // Type-safe Location query result
      interface LocationQueryResult {
        _id: string;
        name: string;
        slug: string;
      }

      const Location = mongoose.model('Location');
      const location = await Location.findById(event.locationId)
        .select('name slug')
        .lean() as LocationQueryResult | null;

      if (!location) {
        throw new Error(`Location not found: ${event.locationId}`);
      }

      const locationName = location.name;
      const locationSlug = location.slug ?? '';
      const text = `${event.characterName} a ${locationName}: ${event.content}`;

      // ✅ Check cache for embedding
      const cacheKey = this.embeddingCacheKey(text);
      let embedding: number[] | null = null;

      if (this.redis) {
        const cached = await this.redis.get(cacheKey);
        if (cached) {
          embedding = JSON.parse(cached);
        }
      }

      if (!embedding) {
        embedding = await this.generateEmbedding(text);
        if (!embedding) {
          throw new Error(`Failed to generate embedding for chat ${event.chatId}`);
        }
        if (this.redis) {
          await this.redis.setEx(cacheKey, config.embeddings.cacheTTL, JSON.stringify(embedding));
        }
      }

      let moderation: ModerationResult | null = null;
      const moderationConfig = await this.getModerationConfig();

      if (moderationConfig.enabled) {
        try {
          moderation = await this.pythonService.moderateText(event.content);
          logger.info(`🛡️ Moderation: ${moderation.label} (${moderation.score}) for ${event.characterName}`);

          if (moderation.label === 'toxic' && moderation.score >= moderationConfig.threshold) {
            await this.createModerationAlert(event, locationName, locationSlug, moderation);
          }
        } catch (moderationError) {
          logger.error('⚠️ Moderation failed (embedding will still be saved):', moderationError);
        }
      }

      // ✅ Save embedding + moderation to DB
      await this.saveChatEmbeddingAndModeration(event.chatId, locationName, embedding, moderation);

      logger.info(`✅ Chat processed: ${event.characterName} @ ${locationName}`);

    } catch (error) {
      logger.error('❌ Error processing chat embedding event:', error);
      throw error;
    }
  }

  /**
   * Handle forum post embedding event (embedding + moderation)
   */
  private async handleForumPostEvent(event: ForumPostEmbeddingEvent): Promise<void> {
    try {
      logger.info(`💬 Processing forum post embedding: ${event.postId}`);

      const text = `${event.authorCharacterName} in ${event.topicSlug}/${event.discussionSlug}: ${event.content}`;

      const cacheKey = this.embeddingCacheKey(text);
      let embedding: number[] | null = null;

      if (this.redis) {
        const cached = await this.redis.get(cacheKey);
        if (cached) {
          embedding = JSON.parse(cached);
        }
      }

      if (!embedding) {
        embedding = await this.generateEmbedding(text);
        if (!embedding) {
          throw new Error(`Failed to generate embedding for forum post ${event.postId}`);
        }
        if (this.redis) {
          await this.redis.setEx(cacheKey, config.embeddings.cacheTTL, JSON.stringify(embedding));
        }
      }

      let moderation: ModerationResult | null = null;
      const moderationConfig = await this.getModerationConfig();

      if (moderationConfig.enabled) {
        try {
          moderation = await this.pythonService.moderateText(event.content);
          logger.info(`🛡️ Moderation: ${moderation.label} (${moderation.score}) for ${event.authorCharacterName}`);

          if (moderation.label === 'toxic' && moderation.score >= moderationConfig.threshold) {
            await this.createForumModerationAlert(event, moderation);
          }
        } catch (moderationError) {
          logger.error('⚠️ Moderation failed (embedding will still be saved):', moderationError);
        }
      }

      await this.saveForumPostEmbeddingAndModeration(event, embedding, moderation);

      logger.info(`✅ Forum post processed: ${event.authorCharacterName} @ ${event.topicSlug}/${event.discussionSlug}`);

    } catch (error) {
      logger.error('❌ Error processing forum post embedding event:', error);
      throw error;
    }
  }

  /**
   * Create a ModerationAlert record for a toxic forum post
   */
  private async createForumModerationAlert(
    event: ForumPostEmbeddingEvent,
    moderation: ModerationResult
  ): Promise<void> {
    try {
      const db = mongoose.connection.db;
      if (!db) return;

      await db.collection('moderation_alerts').insertOne({
        source: 'forum',
        forumPostId: event.postId,
        characterId: event.authorCharacterId,
        characterName: event.authorCharacterName,
        topicSlug: event.topicSlug,
        discussionSlug: event.discussionSlug,
        content: event.content,
        toxicityScore: moderation.score,
        moderationLabel: moderation.label,
        moderationModel: config.moderation.model,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      logger.info(`🚨 ModerationAlert created: score=${moderation.score} for ${event.authorCharacterName}`);
    } catch (error) {
      logger.error('⚠️ Failed to create ModerationAlert:', error);
    }
  }

  /**
   * Handle OnGame message moderation
   */
  private async handleOnGameMessageModeration(event: OnGameMessageModerationEvent): Promise<void> {
    try {
      logger.info(`📧 Processing OnGame message moderation: ${event.subject}`);

      const moderationConfig = await this.getModerationConfig();

      if (!moderationConfig.enabled) {
        logger.info('   ⏭️  Moderation disabled, skipping');
        return;
      }

      let moderation: ModerationResult | null = null;
      try {
        moderation = await this.pythonService.moderateText(event.content);
        logger.info(`   🛡️ Moderation: ${moderation.label} (${moderation.score})`);

        // Update message with moderation results
        const db = mongoose.connection.db;
        if (db) {
          await db.collection('ongame_messages').updateOne(
            { _id: new mongoose.Types.ObjectId(event.messageId) },
            {
              $set: {
                moderationScore: moderation.score,
                moderationLabel: moderation.label,
                moderationModel: config.moderation.model,
                moderationProcessedAt: new Date()
              }
            }
          );
        }

        // Create alert if toxic
        if (moderation.label === 'toxic' && moderation.score >= moderationConfig.threshold) {
          await this.createOnGameModerationAlert(event, moderation);
        }
      } catch (moderationError) {
        logger.error('⚠️ OnGame message moderation failed:', moderationError);
      }

      logger.info(`✅ OnGame message moderation completed: ${event.messageId}`);
    } catch (error) {
      logger.error('❌ Error processing OnGame message moderation:', error);
      throw error;
    }
  }

  /**
   * Handle OffGame message moderation
   */
  private async handleOffGameMessageModeration(event: OffGameMessageModerationEvent): Promise<void> {
    try {
      logger.info(`💬 Processing OffGame message moderation: ${event.messageId}`);

      const moderationConfig = await this.getModerationConfig();

      if (!moderationConfig.enabled) {
        logger.info('   ⏭️  Moderation disabled, skipping');
        return;
      }

      let moderation: ModerationResult | null = null;
      try {
        moderation = await this.pythonService.moderateText(event.content);
        logger.info(`   🛡️ Moderation: ${moderation.label} (${moderation.score})`);

        // Update message with moderation results
        const db = mongoose.connection.db;
        if (db) {
          await db.collection('offgame_messages').updateOne(
            { _id: new mongoose.Types.ObjectId(event.messageId) },
            {
              $set: {
                moderationScore: moderation.score,
                moderationLabel: moderation.label,
                moderationModel: config.moderation.model,
                moderationProcessedAt: new Date()
              }
            }
          );
        }

        // Create alert if toxic
        if (moderation.label === 'toxic' && moderation.score >= moderationConfig.threshold) {
          await this.createOffGameModerationAlert(event, moderation);
        }
      } catch (moderationError) {
        logger.error('⚠️ OffGame message moderation failed:', moderationError);
      }

      logger.info(`✅ OffGame message moderation completed: ${event.messageId}`);
    } catch (error) {
      logger.error('❌ Error processing OffGame message moderation:', error);
      throw error;
    }
  }

  /**
   * Create a ModerationAlert record for a toxic OnGame message
   */
  private async createOnGameModerationAlert(
    event: OnGameMessageModerationEvent,
    moderation: ModerationResult
  ): Promise<void> {
    try {
      const db = mongoose.connection.db;
      if (!db) return;

      // Fetch sender and recipient character names
      const Character = mongoose.model('Character');
      const [sender, recipient] = await Promise.all([
        Character.findById(event.senderId).select('name surname').lean<{ name: string; surname?: string } | null>(),
        Character.findById(event.recipientId).select('name surname').lean<{ name: string; surname?: string } | null>()
      ]);

      const senderName = sender ? `${sender.name} ${sender.surname || ''}`.trim() : 'Unknown';
      const recipientName = recipient ? `${recipient.name} ${recipient.surname || ''}`.trim() : 'Unknown';

      await db.collection('moderation_alerts').insertOne({
        source: 'ongame_message',
        onGameMessageId: event.messageId,
        onGameThreadId: event.threadId,
        mailSenderId: event.senderId,
        mailSenderName: senderName,
        mailRecipientId: event.recipientId,
        mailRecipientName: recipientName,
        mailSubject: event.subject,
        mailMessageType: event.messageType,
        characterId: event.senderId,
        characterName: senderName,
        content: event.content.substring(0, 2000), // Truncate to schema limit
        toxicityScore: moderation.score,
        moderationLabel: moderation.label,
        moderationModel: config.moderation.model,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      logger.info(`   🚨 ModerationAlert created: score=${moderation.score} for ${senderName}`);
    } catch (error) {
      logger.error('⚠️ Failed to create OnGame ModerationAlert:', error);
    }
  }

  /**
   * Create a ModerationAlert record for a toxic OffGame message
   */
  private async createOffGameModerationAlert(
    event: OffGameMessageModerationEvent,
    moderation: ModerationResult
  ): Promise<void> {
    try {
      const db = mongoose.connection.db;
      if (!db) return;

      // Fetch sender character name
      const Character = mongoose.model('Character');
      const sender = await Character.findById(event.senderId).select('name surname').lean<{ name: string; surname?: string } | null>();

      const senderName = sender ? `${sender.name} ${sender.surname || ''}`.trim() : 'Unknown';

      await db.collection('moderation_alerts').insertOne({
        source: 'offgame_message',
        offGameMessageId: event.messageId,
        offGameThreadId: event.threadId,
        mailSenderId: event.senderId,
        mailSenderName: senderName,
        characterId: event.senderId,
        characterName: senderName,
        content: event.content.substring(0, 2000), // Truncate to schema limit
        toxicityScore: moderation.score,
        moderationLabel: moderation.label,
        moderationModel: config.moderation.model,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      logger.info(`   🚨 ModerationAlert created: score=${moderation.score} for ${senderName}`);
    } catch (error) {
      logger.error('⚠️ Failed to create OffGame ModerationAlert:', error);
    }
  }

  /**
   * Save forum post moderation results to MongoDB + embedding to Qdrant + ElasticSearch
   */
  private async saveForumPostEmbeddingAndModeration(
    event: ForumPostEmbeddingEvent,
    embedding: number[],
    moderation: ModerationResult | null
  ): Promise<void> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection not available');
    }

    const updateFields: any = {};

    if (moderation) {
      updateFields.moderationScore = moderation.score;
      updateFields.moderationLabel = moderation.label;
      updateFields.moderationModel = config.moderation.model;
      updateFields.moderationProcessedAt = new Date();
    }

    if (Object.keys(updateFields).length > 0) {
      const result = await db.collection('forum_posts').updateOne(
        { _id: new mongoose.Types.ObjectId(event.postId) },
        { $set: updateFields }
      );

      if (result.matchedCount === 0) {
        throw new Error(`Forum post not found: ${event.postId}`);
      }
    }

    try {
      await this.qdrant.upsert('forum_posts', {
        wait: true,
        points: [{
          id: this.objectIdToUUID(event.postId),
          vector: embedding,
          payload: {
            postId: event.postId,
            topicSlug: event.topicSlug,
            discussionSlug: event.discussionSlug,
            authorCharacterId: event.authorCharacterId,
            authorCharacterName: event.authorCharacterName,
            type: 'forum_post'
          }
        }]
      });
    } catch (error) {
      logger.error('❌ Failed to save to Qdrant (MongoDB saved):', error);
    }

    try {
      await this.elasticsearch.index({
        index: `${config.services.elasticsearch.indexPrefix}_forum_posts`,
        id: event.postId,
        document: {
          postId: event.postId,
          topicSlug: event.topicSlug,
          discussionSlug: event.discussionSlug,
          authorCharacterId: event.authorCharacterId,
          authorCharacterName: event.authorCharacterName,
          content: event.content,
          createdAt: new Date()
        }
      });
    } catch (esError) {
      logger.error('❌ Failed to index to ElasticSearch:', esError);
    }
  }

  /**
   * Get AI moderation configuration (cached)
   */
  private async getModerationConfig(): Promise<{ enabled: boolean; threshold: number }> {
    const now = Date.now();
    if (this.moderationConfigCache && (now - this.moderationConfigCacheTime) < config.moderation.configCacheTTL) {
      return this.moderationConfigCache;
    }

    try {
      const db = mongoose.connection.db;
      if (!db) {
        return { enabled: false, threshold: 0.7 };
      }

      const [enabledDoc, thresholdDoc] = await Promise.all([
        db.collection('system_configurations').findOne({ configKey: 'ai_moderation_enabled' }),
        db.collection('system_configurations').findOne({ configKey: 'ai_moderation_threshold' })
      ]);

      this.moderationConfigCache = {
        // Default attivo: assente/valore non booleano => true, non false.
        // Solo un valore booleano esplicito (incluso false) sovrascrive il default.
        enabled: typeof enabledDoc?.value === 'boolean' ? enabledDoc.value : true,
        threshold: typeof thresholdDoc?.value === 'number' ? thresholdDoc.value : 0.7
      };
      this.moderationConfigCacheTime = now;

      return this.moderationConfigCache;
    } catch (error) {
      logger.error('⚠️ Failed to read moderation config, defaulting to disabled:', error);
      return { enabled: false, threshold: 0.7 };
    }
  }

  /**
   * Create a ModerationAlert record for a toxic message
   */
  private async createModerationAlert(
    event: ChatEmbeddingEvent,
    locationName: string,
    locationSlug: string,
    moderation: ModerationResult
  ): Promise<void> {
    try {
      const db = mongoose.connection.db;
      if (!db) return;

      await db.collection('moderation_alerts').insertOne({
        source: 'chat',
        chatId: event.chatId,
        characterId: event.characterId,
        characterName: event.characterName,
        locationId: event.locationId,
        locationName,
        locationSlug,
        content: event.content,
        toxicityScore: moderation.score,
        moderationLabel: moderation.label,
        moderationModel: config.moderation.model,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      logger.info(`🚨 ModerationAlert created: score=${moderation.score} for ${event.characterName}`);
    } catch (error) {
      logger.error('⚠️ Failed to create ModerationAlert:', error);
    }
  }

  /**
   * Save chat embedding and moderation results to MongoDB + Qdrant
   */
  private async saveChatEmbeddingAndModeration(
    chatId: string,
    locationName: string,
    embedding: number[],
    moderation: ModerationResult | null
  ): Promise<void> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection not available');
    }

    const updateFields: any = {
      locationName,
      contentEmbedding: embedding,
      embeddingModel: config.embeddings.model,
      embeddingGeneratedAt: new Date()
    };

    if (moderation) {
      updateFields.moderationScore = moderation.score;
      updateFields.moderationLabel = moderation.label;
      updateFields.moderationModel = config.moderation.model;
      updateFields.moderationProcessedAt = new Date();
    }

    const result = await db.collection('chats').updateOne(
      { _id: new mongoose.Types.ObjectId(chatId) },
      { $set: updateFields }
    );

    if (result.matchedCount === 0) {
      throw new Error(`Chat not found: ${chatId}`);
    }

    // Fetch full chat document for Qdrant/ElasticSearch indexing
    const chat = await db.collection('chats').findOne({ _id: new mongoose.Types.ObjectId(chatId) });
    if (!chat) {
      throw new Error(`Chat document not found after update: ${chatId}`);
    }

    // Save to Qdrant (chat_messages collection)
    try {
      await this.qdrant.upsert('chat_messages', {
        wait: true,
        points: [{
          id: this.objectIdToUUID(chatId),
          vector: embedding,
          payload: {
            chatId,
            locationId: chat.locationId?.toString() || '',
            characterId: chat.characterId?.toString() || '',
            characterName: chat.characterName || '',
            actionType: chat.actionType || 'say',
            visibility: chat.visibility || 'public',
            type: 'chat'
          }
        }]
      });
    } catch (error) {
      logger.error('❌ Failed to save to Qdrant (MongoDB saved):', error);
    }

    // Save to ElasticSearch (chat_messages index)
    try {
      await this.elasticsearch.index({
        index: `${config.services.elasticsearch.indexPrefix}_chat_messages`,
        id: chatId,
        document: {
          chatId,
          locationId: chat.locationId?.toString() || '',
          characterId: chat.characterId?.toString() || '',
          characterName: chat.characterName || '',
          content: chat.content || '',
          timestamp: chat.timestamp || new Date(),
          actionType: chat.actionType || 'say',
          visibility: chat.visibility || 'public'
        }
      });
    } catch (error) {
      logger.error('❌ Failed to save to ElasticSearch (MongoDB+Qdrant saved):', error);
    }
  }

  /**
   * Handle delete event (document, chat, forum_post)
   * Removes embeddings from Qdrant + ElasticSearch
   */
  private async handleDeleteEvent(event: DeleteEmbeddingEvent): Promise<void> {
    try {
      const entityType = event.entityType as string;
      if (entityType === 'location') {
        logger.warn('⚠️ Ignoring legacy location delete (locations are not indexed in Qdrant)');
        return;
      }

      logger.info(`🗑️  Processing deletion: ${event.entityType} ${event.entityId}`);

      switch (event.entityType) {
        case 'document':
          await this.deleteDocumentEmbeddings(event.entityId);
          break;
        case 'chat':
          await this.deleteChatEmbedding(event.entityId);
          break;
        case 'forum_post':
          await this.deleteForumPostEmbedding(event.entityId);
          break;
      }

      logger.info(`✅ Embeddings deleted: ${event.entityType} ${event.entityId}`);

    } catch (error) {
      logger.error(`❌ Error deleting ${event.entityType} embeddings:`, error);
      throw error; // Re-throw to trigger BullMQ retry
    }
  }

  /**
   * Generate embedding via Python subprocess
   */
  private async generateEmbedding(text: string): Promise<number[] | null> {
    try {
      return await this.pythonService.generateEmbedding(text);
    } catch (error: any) {
      logger.error('Error generating embedding:', error.message);
      throw error; // Re-throw to trigger BullMQ retry
    }
  }

  /**
   * Detect event type from job data
   */
  private detectEventType(data: any):
    | 'document'
    | 'document_chunk'
    | 'chat'
    | 'forum_post'
    | 'delete' {
    if (data.entityType && data.entityId) return 'delete';
    if (data.chunkId) return 'document_chunk';
    if (data.postId && data.topicSlug) return 'forum_post';
    if (data.chatId) return 'chat';
    return 'document';
  }

  /**
   * Check if error is permanent (validation, missing data)
   */
  private isPermanentError(error: Error): boolean {
    const permanentErrors = [
      'Invalid text',
      'Missing',
      'not found',
      'Too long',
      'Text cannot be empty'
    ];
    return permanentErrors.some(msg => error.message.includes(msg));
  }

  /**
   * Save document embedding to MongoDB + Qdrant
   */
  private async saveDocumentEmbedding(
    documentId: string,
    embedding: number[],
    documentType: 'ambientazione' | 'regolamento' | 'lore'
  ): Promise<void> {
    // ✅ Save to MongoDB
    const Document = mongoose.model('Document');
    await Document.findByIdAndUpdate(documentId, {
      contentEmbedding: embedding,
      embeddingModel: config.embeddings.model,
      embeddingGeneratedAt: new Date()
    });

    // ✅ ALSO save to Qdrant (for fast vector search)
    try {
      await this.qdrant.upsert('documents', {
        wait: true,
        points: [{
          id: this.objectIdToUUID(documentId),
          vector: embedding,
          payload: {
            documentId,
            documentType  // ✅ Use actual document type instead of 'document' literal
          }
        }]
      });
      logger.info(`✅ Embedding saved to MongoDB + Qdrant (type: ${documentType})`);
    } catch (error) {
      logger.error('❌ Failed to save to Qdrant (MongoDB saved):', error);
      // Don't throw - MongoDB save succeeded, Qdrant is optional
    }
  }

  /**
   * Save document chunk embedding to Qdrant + ElasticSearch
   */
  /**
   * Save document chunk to MongoDB + Qdrant + ElasticSearch
   */
  private async saveDocumentChunk(
    documentId: string,
    title: string,
    chunk: ParsedChunk,
    vectorPieces: VectorPiece[],
    documentType: 'ambientazione' | 'regolamento' | 'lore',
    splitIndex: number = 0,
    splitTotal: number = 1
  ): Promise<void> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection not available');
    }

    // ID deterministici da (documentId, slug, splitIndex): un retry di Bull o
    // un re-embed dopo modifica del documento sovrascrive lo stesso punto
    // invece di crearne uno nuovo. Con crypto.randomUUID() (comportamento
    // precedente) ogni tentativo produceva un punto orfano che nessuna query
    // successiva cancellava mai — vedi incidente 2026-08-15, Qdrant/ES a 3818
    // punti contro 453 chunk reali in Mongo.
    const chunkKey = `${documentId}:${chunk.slug}:${splitIndex}`;
    const chunkId = chunkKey;
    const pointId = this.stableUUID(chunkKey);

    // ✅ Save chunk to MongoDB documentchunks collection
    // Chiave di upsert include splitIndex: una sezione spezzata in più pezzi
    // (splitTotal > 1) deve produrre più righe distinte, non sovrascriversi
    // a vicenda. slug+documentId restano la chiave di RIAGGANCIO per il
    // retrieval (DocumentController.semanticSearch ricompone i fratelli).
    try {
      await db.collection('documentchunks').updateOne(
        {
          documentId,
          slug: chunk.slug,
          splitIndex
        },
        {
          $set: {
            chunkId,
            documentId,
            slug: chunk.slug,
            heading: chunk.heading,
            content: chunk.content,
            headingLevel: chunk.headingLevel,
            parentSlug: chunk.parentSlug,
            order: chunk.order,
            splitIndex,
            splitTotal,
            isActive: true,
            embeddingModel: config.embeddings.model,
            vectorPieces: vectorPieces.length,
            vectorLayout: VECTOR_LAYOUT,
            lastUpdated: new Date()
          }
        },
        { upsert: true }
      );
    } catch (mongoError) {
      logger.error('❌ Failed to save chunk to MongoDB:', mongoError);
      // Don't throw - continue with Qdrant/ES
    }

    // ✅ Save to Qdrant (vector search): un punto per pezzo. Il pezzo 0 mantiene l'id storico della sezione.
    if (vectorPieces.length > 0) {
      await this.qdrant.upsert('document_chunks', {
        wait: true,
        points: vectorPieces.map((piece, pieceIndex) => ({
          id: pieceIndex === 0 ? pointId : this.stableUUID(`${chunkKey}#p${pieceIndex}`),
          vector: piece.embedding,
          payload: {
            chunkId,
            documentId,
            slug: chunk.slug,
            heading: chunk.heading,
            documentType,
            headingLevel: chunk.headingLevel,
            parentSlug: chunk.parentSlug,
            splitIndex,
            splitTotal,
            isActive: true,
            order: chunk.order,
            pieceIndex,
            pieceTotal: vectorPieces.length,
            pieceStart: piece.start,
            pieceEnd: piece.end
          }
        }))
      });
    }
    // Una sezione accorciata o riscritta ha meno pezzi di prima: i punti in eccesso vanno tolti
    // (e, se non ci sono più pezzi, tutti quelli della sezione)
    await this.qdrant.delete('document_chunks', {
      wait: true,
      filter: {
        must: [
          { key: 'chunkId', match: { value: chunkId } },
          { key: 'pieceIndex', range: { gte: vectorPieces.length } }
        ]
      }
    });

    // ✅ Save to ElasticSearch (keyword search)
    try {
      await this.elasticsearch.index({
        index: `${config.services.elasticsearch.indexPrefix}_document_chunks`,
        id: chunkId,
        document: {
          chunkId,
          documentId,
          slug: chunk.slug,
          title,
          heading: chunk.heading,
          content: chunk.content,
          documentType,
          headingLevel: chunk.headingLevel,
          parentSlug: chunk.parentSlug,
          splitIndex,
          splitTotal,
          isActive: true,
          order: chunk.order
        }
      });
    } catch (esError) {
      logger.error('❌ Failed to index to ElasticSearch:', esError);
      // Don't throw - Qdrant save succeeded
    }
  }

  private async saveDocumentChunkEmbedding(
    event: DocumentChunkEmbeddingEvent,
    embedding: number[]
  ): Promise<void> {
    // Generate UUID for Qdrant point ID
    const pointId = crypto.randomUUID();

    // ✅ Save to Qdrant (vector search)
    await this.qdrant.upsert('document_chunks', {
      wait: true,
      points: [{
        id: pointId,
        vector: embedding,
        payload: {
          chunkId: event.chunkId,
          documentId: event.documentId,
          slug: event.slug,
          heading: event.title,
          documentType: event.documentType,
          headingLevel: event.headingLevel,
          parentSlug: event.parentSlug,
          isActive: true,
          order: event.order
        }
      }]
    });

    logger.info(`✅ Chunk embedding saved to Qdrant (type: ${event.documentType}, level: H${event.headingLevel})`);

    // ✅ ALSO save to ElasticSearch (keyword search)
    try {
      await this.elasticsearch.index({
        index: `${config.services.elasticsearch.indexPrefix}_document_chunks`,
        id: event.chunkId,
        document: {
          chunkId: event.chunkId,
          documentId: event.documentId,
          slug: event.slug,
          heading: event.title,
          content: event.content,
          documentType: event.documentType,
          headingLevel: event.headingLevel,
          parentSlug: event.parentSlug,
          isActive: true,
          order: event.order
        }
      });
      logger.info(`✅ Chunk also indexed to ElasticSearch (keyword search)`);
    } catch (error) {
      logger.error('❌ Failed to index to ElasticSearch (Qdrant saved):', error);
      // Don't throw - Qdrant save succeeded, ElasticSearch is optional
    }
  }

  // saveChatEmbedding replaced by saveChatEmbeddingAndModeration above

  /**
   * Delete all document chunks (Qdrant + ElasticSearch)
   * Called when a document is deleted
   */
  private async deleteDocumentEmbeddings(documentId: string): Promise<void> {
    try {
      // Delete from ElasticSearch (all chunks for this document)
      await this.elasticsearch.deleteByQuery({
        index: `${config.services.elasticsearch.indexPrefix}_document_chunks`,
        body: {
          query: {
            term: { documentId }
          }
        }
      });

      // Delete from Qdrant (filter by documentId in payload)
      await this.qdrant.delete('document_chunks', {
        wait: true,
        filter: {
          must: [{ key: 'documentId', match: { value: documentId } }]
        }
      });

      // Delete from MongoDB (mancava: gli indici di ricerca venivano ripuliti
      // ma i chunk restavano orfani in documentchunks, mai riletti da nulla
      // ma mai ripuliti neanche loro)
      const db = mongoose.connection.db;
      if (db) {
        await db.collection('documentchunks').deleteMany({ documentId });
      }

      logger.info(`✅ Deleted all chunks for document ${documentId}`);
    } catch (error) {
      logger.error(`❌ Failed to delete document chunks:`, error);
      throw error;
    }
  }

  /**
   * Rimuove da MongoDB + Qdrant + ElasticSearch i chunk di un documento la
   * cui chiave (documentId, slug, splitIndex) non è più tra quelle appena
   * salvate. Va chiamato SOLO dopo che handleDocumentEvent ha rigenerato
   * l'intera gerarchia H2/H3 con successo (currentChunkKeys deve essere
   * completo, altrimenti si rischia di cancellare chunk validi).
   */
  private async pruneStaleChunks(documentId: string, currentChunkKeys: Set<string>): Promise<void> {
    const db = mongoose.connection.db;
    if (!db) return;

    const existing = await db.collection('documentchunks')
      .find({ documentId })
      .project({ slug: 1, splitIndex: 1 })
      .toArray();

    const stale = existing.filter(
      (doc) => !currentChunkKeys.has(`${documentId}:${doc.slug}:${doc.splitIndex}`)
    );

    if (stale.length === 0) return;

    logger.info(`   🧹 Pruning ${stale.length} stale chunk(s) for document ${documentId} (sezioni rinominate/rimosse)`);

    const staleChunkIds = stale.map((doc) => `${documentId}:${doc.slug}:${doc.splitIndex}`);

    await db.collection('documentchunks').deleteMany({
      _id: { $in: stale.map((doc) => doc._id) }
    });

    try {
      // Per filtro e non per id: una sezione ha un punto per pezzo
      await this.qdrant.delete('document_chunks', {
        wait: true,
        filter: { must: [{ key: 'chunkId', match: { any: staleChunkIds } }] }
      });
    } catch (error) {
      logger.error('❌ Failed to prune stale chunks from Qdrant:', error);
    }

    try {
      await this.elasticsearch.deleteByQuery({
        index: `${config.services.elasticsearch.indexPrefix}_document_chunks`,
        body: {
          query: { terms: { chunkId: staleChunkIds } }
        }
      });
    } catch (error) {
      logger.error('❌ Failed to prune stale chunks from ElasticSearch:', error);
    }
  }

  /**
   * Delete chat embedding from Qdrant
   */
  private async deleteChatEmbedding(chatId: string): Promise<void> {
    try {
      await this.qdrant.delete('chat_messages', {
        wait: true,
        points: [this.objectIdToUUID(chatId)]
      });

      await this.elasticsearch.delete({
        index: `${config.services.elasticsearch.indexPrefix}_chat_messages`,
        id: chatId
      }).catch(() => {});

      logger.info(`✅ Deleted chat embedding from Qdrant + ElasticSearch`);
    } catch (error) {
      logger.error(`❌ Failed to delete chat:`, error);
      throw error;
    }
  }

  /**
   * Delete forum post embedding from Qdrant + ElasticSearch
   */
  private async deleteForumPostEmbedding(postId: string): Promise<void> {
    try {
      await this.qdrant.delete('forum_posts', {
        wait: true,
        points: [this.objectIdToUUID(postId)]
      });

      await this.elasticsearch.delete({
        index: `${config.services.elasticsearch.indexPrefix}_forum_posts`,
        id: postId
      }).catch(() => {});

      logger.info(`✅ Deleted forum post embedding from Qdrant + ElasticSearch`);
    } catch (error) {
      logger.error(`❌ Failed to delete forum post:`, error);
      throw error;
    }
  }
}
