import { randomUUID } from 'node:crypto';
import type PQueue from 'p-queue';
import type { Store } from '../db';
import type { HistoryLine } from '../bot/prompt';
import type { StateStore } from '../bot/psyche/store';
import { ImpressionCache } from '../bot/psyche/impression';
import { respond } from '../bot/responder';
import type { Llm } from '../shared/ollama';
import type { World } from '../world/world';
import { BotError, toConfig } from './bots';
import type { ChatMessage, Conversation, Settings } from './types';

const MAX_CONTENT = 3000;
const MAX_POSITION = 50;
const MAX_GUEST_NAME = 60;

export interface ConversationDeps {
  store: Store;
  state: StateStore;
  world: World;
  /** Il modello e le impostazioni valgono al momento della richiesta: si cambiano dal sito senza riavviare. */
  settings: () => Promise<Settings>;
  llm: (model: string | null) => { llm: Llm; model: string };
  /** Il modello di un singolo passo, se ne ha uno proprio. */
  llmFor?: (step: string) => Llm | undefined;
  /** Una sola generazione alla volta: Ollama in locale elabora una richiesta per volta. */
  queue: PQueue;
}

export type SendResult = { player: ChatMessage; reply: ChatMessage | null; error?: string };

const slug = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export class ConversationService {
  /** Conversazioni con una battuta in corso: una seconda richiesta contemporanea sarebbe una risposta a metà storia. */
  private readonly busy = new Set<string>();
  /** I giudizi sull'aspetto dipendono dal modello: una cache per modello. */
  private readonly impressions = new Map<string, ImpressionCache>();

  constructor(private readonly deps: ConversationDeps) {}

  /** Chi parla: una persona copiata (`personId`) o un ospite con un nome libero (`guestName`). */
  async create(input: { botId: string; personId?: string; guestName?: string }): Promise<Conversation> {
    const { store } = this.deps;
    const bot = await store.bots.findOne({ _id: input.botId });
    if (!bot) throw new BotError(404, 'Bot non trovato');
    const place = await store.places.findOne({ _id: bot.locationId });

    let playerId: string, playerName: string, isGuest: boolean;
    if (input.personId) {
      const p = await store.people.findOne({ _id: input.personId });
      if (!p) throw new BotError(404, 'Personaggio non trovato');
      [playerId, playerName, isGuest] = [p._id, `${p.name} ${p.surname}`.trim(), false];
    } else {
      const name = (input.guestName ?? '').trim().slice(0, MAX_GUEST_NAME);
      if (name.length < 2 || !slug(name)) throw new BotError(400, 'Scrivi un nome (almeno 2 lettere) o scegli un personaggio');
      [playerId, playerName, isGuest] = [`guest:${slug(name)}`, name, true];
    }
    const now = new Date();
    const conv: Conversation = {
      _id: randomUUID(), botId: bot._id, botName: bot.name, placeId: bot.locationId, placeName: place?.name ?? '(luogo non più presente)',
      playerId, playerName, isGuest, createdAt: now, updatedAt: now, messageCount: 0, lastText: '',
    };
    await store.conversations.insertOne(conv);
    return conv;
  }

  async list(botId?: string): Promise<Conversation[]> {
    return this.deps.store.conversations.find(botId ? { botId } : {}).sort({ updatedAt: -1 }).limit(200).toArray();
  }

  async get(id: string): Promise<{ conversation: Conversation; messages: ChatMessage[] }> {
    const conversation = await this.deps.store.conversations.findOne({ _id: id });
    if (!conversation) throw new BotError(404, 'Conversazione non trovata');
    return { conversation, messages: await this.deps.store.messages.find({ conversationId: id }).sort({ at: 1 }).toArray() };
  }

  async remove(id: string): Promise<void> {
    if (this.busy.has(id)) throw new BotError(409, 'Il bot sta rispondendo: aspetta la fine');
    await this.get(id);
    await this.deps.store.messages.deleteMany({ conversationId: id });
    await this.deps.store.conversations.deleteOne({ _id: id });
  }

  /** Scrive il giocatore e fa rispondere il bot. Può durare fino a un paio di minuti (il modello è locale). */
  async send(id: string, rawContent: unknown, rawPosition?: unknown): Promise<SendResult> {
    const content = typeof rawContent === 'string' ? rawContent.trim() : '';
    if (content.length === 0 || content.length > MAX_CONTENT) throw new BotError(400, `Il messaggio deve avere da 1 a ${MAX_CONTENT} caratteri`);
    const position = typeof rawPosition === 'string' && rawPosition.trim() ? rawPosition.trim().slice(0, MAX_POSITION) : undefined;
    if (this.busy.has(id)) throw new BotError(409, 'Il bot sta ancora rispondendo: aspetta la fine');

    const { conversation } = await this.get(id);
    const botDoc = await this.deps.store.bots.findOne({ _id: conversation.botId });
    if (!botDoc) throw new BotError(404, 'Il bot di questa conversazione non esiste più');

    this.busy.add(id);
    try {
      const player = await this.append(conversation, { role: 'player', characterId: conversation.playerId, characterName: conversation.playerName, content, ...(position ? { position } : {}) });
      const bot = toConfig(botDoc);
      const settings = await this.deps.settings();
      const { llm, model } = this.deps.llm(settings.model);

      const history: HistoryLine[] = (await this.deps.store.messages.find({ conversationId: id }).sort({ at: -1 }).limit(bot.historySize).toArray())
        .reverse()
        .map((m) => ({ characterId: m.characterId, characterName: m.characterName, content: m.content, ...(m.position ? { position: m.position } : {}) }));

      let result;
      try {
        result = await this.deps.queue.add(() => respond(bot, history, { llm, ...(this.deps.llmFor ? { llmFor: this.deps.llmFor } : {}), store: this.deps.state, world: this.deps.world, pipeline: settings.pipeline, impressions: this.cacheFor(model) }));
      } catch (error: unknown) {
        // Il messaggio del giocatore resta: si può riprovare. Il motivo si dice, senza prompt né risposte.
        return { player, reply: null, error: `Il modello non ha risposto: ${error instanceof Error ? error.message : String(error)}` };
      }
      if (!result) return { player, reply: null, error: 'Il bot non ha prodotto una battuta (il modello ha restituito testo vuoto)' };

      const reply = await this.append(conversation, { role: 'bot', characterId: bot.characterId, characterName: bot.name, content: result.content, ...(position ? { position } : {}), debug: result.debug, model });
      return { player, reply };
    } finally {
      this.busy.delete(id);
    }
  }

  private cacheFor(model: string): ImpressionCache {
    let cache = this.impressions.get(model);
    if (!cache) this.impressions.set(model, (cache = new ImpressionCache()));
    return cache;
  }

  private async append(conversation: Conversation, m: Omit<ChatMessage, '_id' | 'conversationId' | 'at'>): Promise<ChatMessage> {
    const message: ChatMessage = { _id: randomUUID(), conversationId: conversation._id, at: new Date(), ...m };
    await this.deps.store.messages.insertOne(message);
    await this.deps.store.conversations.updateOne({ _id: conversation._id }, { $set: { updatedAt: message.at, lastText: message.content.slice(0, 160) }, $inc: { messageCount: 1 } });
    return message;
  }
}
