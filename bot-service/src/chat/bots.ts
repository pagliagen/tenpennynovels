import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Store } from '../db';
import { botDefSchema, botSchema, type BotConfig } from '../bot/config';
import type { MongoStore } from '../bot/psyche/store';
import type { BotDoc } from './types';

/** Ciò che arriva dal sito: la scheda senza id (lo dà il servizio), col luogo dove il bot lavora. */
export const botInputSchema = botDefSchema.omit({ characterId: true }).extend({ locationId: z.string().min(1, 'scegli il luogo dove lavora') });
export type BotInput = z.infer<typeof botInputSchema>;

export class BotError extends Error {
  constructor(readonly status: number, message: string, readonly details?: unknown) { super(message); }
}

/** Gli errori di validazione, in una forma che il sito può mostrare accanto al campo. */
function validate(input: unknown): BotInput {
  const r = botInputSchema.safeParse(input);
  if (!r.success) throw new BotError(400, 'Scheda non valida', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

export function toConfig(doc: BotDoc): BotConfig {
  const { _id, createdAt: _c, updatedAt: _u, ...rest } = doc;
  return botSchema.parse({ ...rest, characterId: _id });
}

export class BotRepo {
  constructor(private readonly store: Store, private readonly memory: MongoStore) {}

  list(): Promise<BotDoc[]> {
    return this.store.bots.find({}).sort({ name: 1 }).toArray();
  }

  async get(id: string): Promise<BotDoc> {
    const doc = await this.store.bots.findOne({ _id: id });
    if (!doc) throw new BotError(404, 'Bot non trovato');
    return doc;
  }

  private async assertPlace(locationId: string): Promise<void> {
    const place = await this.store.places.findOne({ _id: locationId });
    if (!place) throw new BotError(400, 'Scheda non valida', [{ path: 'locationId', message: 'il luogo non esiste (aggiorna i dati dalla sorgente?)' }]);
    if (place.level !== 'location') throw new BotError(400, 'Scheda non valida', [{ path: 'locationId', message: 'un bot lavora in un luogo, non in un quartiere o distretto' }]);
  }

  async create(input: unknown): Promise<BotDoc> {
    const data = validate(input);
    await this.assertPlace(data.locationId);
    const now = new Date();
    const doc: BotDoc = { ...data, characterId: randomUUID(), _id: '', createdAt: now, updatedAt: now };
    doc._id = doc.characterId;
    await this.store.bots.insertOne(doc);
    return doc;
  }

  async update(id: string, input: unknown): Promise<BotDoc> {
    const existing = await this.get(id);
    const data = validate(input);
    await this.assertPlace(data.locationId);
    const doc: BotDoc = { ...data, characterId: id, _id: id, createdAt: existing.createdAt, updatedAt: new Date() };
    await this.store.bots.replaceOne({ _id: id }, doc);
    return doc;
  }

  /** Elimina il bot, ciò che ricorda e le sue conversazioni. */
  async remove(id: string): Promise<void> {
    await this.get(id);
    const convs = await this.store.conversations.find({ botId: id }, { projection: { _id: 1 } }).toArray();
    await this.store.messages.deleteMany({ conversationId: { $in: convs.map((c) => c._id) } });
    await this.store.conversations.deleteMany({ botId: id });
    await this.memory.forgetBot(id);
    await this.store.bots.deleteOne({ _id: id });
  }

  /** Il bot dimentica umore e rapporti; le conversazioni restano come storico. */
  async resetMemory(id: string): Promise<void> {
    await this.get(id);
    await this.memory.forgetBot(id);
  }
}
