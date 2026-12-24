import { MongoClient, type Collection } from 'mongodb';
import type { BotPromise, Heard, MoodState, Relation } from './types';

/** Stato persistente del servizio: l'umore di ogni bot e cosa sa di ogni giocatore. */
export interface StateStore {
  getMood(botId: string): Promise<MoodState | null>;
  saveMood(mood: MoodState): Promise<void>;
  getRelations(botId: string, playerIds: string[]): Promise<Map<string, Relation>>;
  saveRelation(rel: Relation): Promise<void>;
  /** Le promesse aperte del bot, dalla più vecchia. */
  getPromises(botId: string): Promise<BotPromise[]>;
  savePromise(promise: BotPromise): Promise<void>;
  /** Le cose sentite dire, dalla più vecchia. */
  getHeard(botId: string): Promise<Heard[]>;
  saveHeard(heard: Heard): Promise<void>;
  /** Il database risponde (per `/health`). */
  ping(): Promise<void>;
  close(): Promise<void>;
}

export class MemoryStore implements StateStore {
  private moods = new Map<string, MoodState>();
  private relations = new Map<string, Relation>();
  private promises = new Map<string, BotPromise>();
  private heard: Heard[] = [];

  async getMood(botId: string): Promise<MoodState | null> {
    return this.moods.get(botId) ?? null;
  }
  async saveMood(mood: MoodState): Promise<void> {
    this.moods.set(mood.botId, mood);
  }
  async getRelations(botId: string, playerIds: string[]): Promise<Map<string, Relation>> {
    const out = new Map<string, Relation>();
    for (const id of playerIds) {
      const rel = this.relations.get(`${botId}:${id}`);
      if (rel) out.set(id, rel);
    }
    return out;
  }
  async saveRelation(rel: Relation): Promise<void> {
    this.relations.set(`${rel.botId}:${rel.playerId}`, rel);
  }
  async getPromises(botId: string): Promise<BotPromise[]> {
    return [...this.promises.values()].filter((p) => p.botId === botId);
  }
  async savePromise(promise: BotPromise): Promise<void> {
    this.promises.set(promise.id, promise);
  }
  async getHeard(botId: string): Promise<Heard[]> {
    return this.heard.filter((h) => h.botId === botId);
  }
  async saveHeard(heard: Heard): Promise<void> {
    this.heard.push(heard);
  }
  async ping(): Promise<void> {}
  async close(): Promise<void> {}
}

type MoodDoc = Omit<MoodState, 'botId'> & { _id: string };

export class MongoStore implements StateStore {
  private constructor(
    private readonly client: MongoClient,
    private readonly moods: Collection<MoodDoc>,
    private readonly relations: Collection<Relation>,
    private readonly promises: Collection<BotPromise>,
    private readonly heard: Collection<Heard>,
  ) {}

  /** Il database è quello dell'URI (`botservice`), solo del servizio. */
  static async connect(uri: string): Promise<MongoStore> {
    const client = new MongoClient(uri);
    await client.connect();
    return MongoStore.fromClient(client);
  }

  /** Su un client già connesso (quello del servizio): `close()` lo chiude, chi lo possiede non deve chiuderlo due volte. */
  static async fromClient(client: MongoClient): Promise<MongoStore> {
    const db = client.db();
    const relations = db.collection<Relation>('relations');
    await relations.createIndex({ botId: 1, playerId: 1 }, { unique: true });
    const promises = db.collection<BotPromise>('bot_promises');
    await promises.createIndex({ botId: 1, createdAt: 1 });
    const heard = db.collection<Heard>('bot_heard');
    await heard.createIndex({ botId: 1, at: 1 });
    return new MongoStore(client, db.collection<MoodDoc>('bot_moods'), relations, promises, heard);
  }

  /** Dimentica un bot: il suo umore, ciò che sa di ognuno, le promesse e le cose sentite. */
  async forgetBot(botId: string): Promise<void> {
    await Promise.all([this.moods.deleteOne({ _id: botId }), this.relations.deleteMany({ botId }), this.promises.deleteMany({ botId }), this.heard.deleteMany({ botId })]);
  }

  /** Tutti i rapporti di un bot (per mostrarli nel sito). */
  async allRelations(botId: string): Promise<Relation[]> {
    return this.relations.find({ botId }, { projection: { _id: 0 } }).sort({ interactions: -1 }).toArray();
  }

  async getMood(botId: string): Promise<MoodState | null> {
    const doc = await this.moods.findOne({ _id: botId });
    return doc ? { botId, pad: doc.pad, updatedAt: doc.updatedAt } : null;
  }

  async saveMood(mood: MoodState): Promise<void> {
    await this.moods.replaceOne({ _id: mood.botId }, { pad: mood.pad, updatedAt: mood.updatedAt }, { upsert: true });
  }

  async getRelations(botId: string, playerIds: string[]): Promise<Map<string, Relation>> {
    if (playerIds.length === 0) return new Map();
    const docs = await this.relations.find({ botId, playerId: { $in: playerIds } }, { projection: { _id: 0 } }).toArray();
    return new Map(docs.map((d) => [d.playerId, d]));
  }

  async saveRelation(rel: Relation): Promise<void> {
    await this.relations.replaceOne({ botId: rel.botId, playerId: rel.playerId }, rel, { upsert: true });
  }

  async getPromises(botId: string): Promise<BotPromise[]> {
    return this.promises.find({ botId }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray();
  }

  async savePromise(promise: BotPromise): Promise<void> {
    await this.promises.replaceOne({ botId: promise.botId, id: promise.id }, promise, { upsert: true });
  }

  async getHeard(botId: string): Promise<Heard[]> {
    return this.heard.find({ botId }, { projection: { _id: 0 } }).sort({ at: 1 }).toArray();
  }

  async saveHeard(heard: Heard): Promise<void> {
    await this.heard.insertOne({ ...heard });
  }

  async dropHeard(botId: string, id: string): Promise<void> {
    await this.heard.deleteOne({ botId, id });
  }

  /** Chiude (toglie) una promessa: lo decide chi conduce il gioco, non il modello. */
  async closePromise(botId: string, id: string): Promise<void> {
    await this.promises.deleteOne({ botId, id });
  }

  async ping(): Promise<void> {
    await this.client.db().command({ ping: 1 });
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
