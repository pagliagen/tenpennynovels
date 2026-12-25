import PQueue from 'p-queue';
import type { Config } from '../config';
import type { Store } from '../db';
import { AGENTS } from '../bot/agents';
import { MongoStore } from '../bot/psyche/store';
import { BotError, BotRepo } from '../chat/bots';
import { ConversationService } from '../chat/conversations';
import { SettingsRepo } from '../chat/settings';
import { checkOllama, type Llm } from '../shared/ollama';
import { createLlm, stepLlmFactory } from '../shared/llm';
import { checkOpenRouter } from '../shared/openrouter';
import { OllamaEmbedder } from '../shared/embed';
import { logger } from '../shared/logger';
import { runSync } from '../sync/run';
import { LocalWorld } from '../world/localWorld';
import { newsStatus } from '../world/news';
import { CONDITIONS, WeatherSource, type Condition } from '../world/weather';
import { BOT_TEMPLATE } from '../chat/template';

export interface ApiResult { status: number; body: unknown }
export type ApiHandler = (method: string, path: string, body: unknown) => Promise<ApiResult | null>;
const ok = (body: unknown, status = 200): ApiResult => ({ status, body });

/** `revise1`, `critique2`… → `revise`, `critique`: si raggruppano per tipo di passo. */
const stepKind = (step: string): string => step.replace(/\d+$/, '');

/** Le rotte JSON del sito. Nessuna conosce la sorgente: parlano solo di ciò che il servizio ha copiato e di ciò che ricorda. */
export async function createApi(config: Config, store: Store): Promise<{ handle: ApiHandler; shutdown: () => void }> {
  const state = await MongoStore.fromClient(store.client);
  const settingsRepo = new SettingsRepo(store);
  const bots = new BotRepo(store, state);
  const embedder = new OllamaEmbedder(config.ollamaUrl, config.embedModel);
  const weather = new WeatherSource((await settingsRepo.get()).weatherEnabled);
  const world = new LocalWorld(store, embedder, weather);
  const queue = new PQueue({ concurrency: 1 });
  let syncing = false;

  // Un client per modello: ricorda se il modello rifiuta il parametro `think`, senza riprovare a ogni richiesta.
  const clients = new Map<string, Llm>();
  const llm = (override: string | null) => {
    // Un modello scelto per Ollama («gemma4:12b») non esiste su OpenRouter, che vuole «fornitore/modello»: vale quello di default.
    const model = override && (config.provider === 'ollama' || override.includes('/')) ? override : config.model;
    if (!clients.has(model)) clients.set(model, createLlm(config, model));
    return { llm: clients.get(model)!, model };
  };
  const llmFor = stepLlmFactory(config);
  const conversations = new ConversationService({ store, state, world, settings: () => settingsRepo.get(), llm, llmFor, queue });

  async function handle(method: string, path: string, body: unknown): Promise<ApiResult | null> {
    let m: RegExpExecArray | null;
    const is = (verb: string, re: RegExp): boolean => method === verb && (m = re.exec(path)) !== null;
    const id = (): string => decodeURIComponent(m![1]!);

    // --- stato e sincronizzazione ------------------------------------------------------------------------------
    if (is('GET', /^\/api\/status$/)) {
      const settings = await settingsRepo.get();
      const model = settings.model && (config.provider === 'ollama' || settings.model.includes('/')) ? settings.model : config.model;
      const [chatModel, embedModel, mongo, lastSync, counts] = await Promise.all([
        config.provider === 'openrouter' ? checkOpenRouter(config.openrouterKey ?? '') : checkOllama(config.ollamaUrl, model),
        checkOllama(config.ollamaUrl, config.embedModel),
        store.db.command({ ping: 1 }).then(() => true, () => false),
        store.syncRuns.find({}).sort({ startedAt: -1 }).limit(1).next(),
        Promise.all([store.places.countDocuments(), store.people.countDocuments(), store.news.countDocuments(), store.lore.countDocuments(), store.bots.countDocuments(), store.conversations.countDocuments()]),
      ]);
      return ok({
        models: { chat: model, embed: config.embedModel },
        chatModel, embedModel, mongo,
        sourceConfigured: config.sourceUri !== null,
        syncing,
        lastSync,
        counts: { places: counts[0], people: counts[1], news: counts[2], lore: counts[3], bots: counts[4], conversations: counts[5] },
      });
    }

    if (is('POST', /^\/api\/sync$/)) {
      if (!config.sourceUri) return ok({ error: 'Nessuna sorgente configurata (SOURCE_MONGODB_URI)' }, 503);
      if (syncing) return ok({ error: 'Un aggiornamento è già in corso' }, 409);
      syncing = true;
      try {
        return ok(await runSync({ sourceUri: config.sourceUri, store, embedder }));
      } finally {
        syncing = false;
      }
    }

    // --- il mondo copiato ----------------------------------------------------------------------------------------
    if (is('GET', /^\/api\/places$/)) return ok(await store.places.find({}).sort({ name: 1 }).toArray());
    if (is('GET', /^\/api\/people$/)) return ok(await store.people.find({}).sort({ surname: 1, name: 1 }).toArray());
    if (is('GET', /^\/api\/news$/)) {
      const now = new Date();
      return ok((await store.news.find({}).sort({ startsAt: -1 }).toArray()).map((n) => ({ ...n, status: newsStatus(n, now) })));
    }
    if (is('GET', /^\/api\/lore$/)) return ok(await store.lore.find({}, { projection: { embedding: 0 } }).sort({ title: 1, _id: 1 }).toArray());

    // --- bot ---------------------------------------------------------------------------------------------------------
    if (is('GET', /^\/api\/bots$/)) {
      const [list, places] = await Promise.all([bots.list(), store.places.find({}, { projection: { name: 1 } }).toArray()]);
      const placeName = new Map(places.map((p) => [p._id, p.name]));
      return ok(list.map((b) => ({ ...b, placeName: placeName.get(b.locationId) ?? null })));
    }
    if (is('GET', /^\/api\/bots\/template$/)) return ok(BOT_TEMPLATE);
    if (is('POST', /^\/api\/bots$/)) return ok(await bots.create(body), 201);
    if (is('GET', /^\/api\/bots\/([^/]+)\/memory$/)) {
      const botId = id();
      await bots.get(botId);
      const relations = await state.allRelations(botId);
      return ok({ mood: await state.getMood(botId), relations, promises: await state.getPromises(botId), heard: await state.getHeard(botId) });
    }
    if (is('POST', /^\/api\/bots\/([^/]+)\/promises\/[^/]+\/close$/)) { await state.closePromise(id(), path.split('/').at(-2)!); return ok({ ok: true }); }
    if (is('POST', /^\/api\/bots\/([^/]+)\/heard\/[^/]+\/drop$/)) { await state.dropHeard(id(), path.split('/').at(-2)!); return ok({ ok: true }); }
    if (is('POST', /^\/api\/bots\/([^/]+)\/reset-memory$/)) { await bots.resetMemory(id()); return ok({ ok: true }); }
    if (is('GET', /^\/api\/bots\/([^/]+)$/)) return ok(await bots.get(id()));
    if (is('PUT', /^\/api\/bots\/([^/]+)$/)) return ok(await bots.update(id(), body));
    if (is('DELETE', /^\/api\/bots\/([^/]+)$/)) { await bots.remove(id()); return ok({ ok: true }); }

    // --- conversazioni -------------------------------------------------------------------------------------------
    if (is('GET', /^\/api\/conversations$/)) return ok(await conversations.list());
    if (is('POST', /^\/api\/conversations$/)) {
      const b = (body ?? {}) as Record<string, unknown>;
      const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
      const botId = str(b['botId']);
      if (!botId) throw new BotError(400, 'botId mancante');
      const personId = str(b['personId']);
      const guestName = str(b['guestName']);
      return ok(await conversations.create({ botId, ...(personId ? { personId } : {}), ...(guestName ? { guestName } : {}) }), 201);
    }
    if (is('GET', /^\/api\/conversations\/([^/]+)$/)) return ok(await conversations.get(id()));
    if (is('DELETE', /^\/api\/conversations\/([^/]+)$/)) { await conversations.remove(id()); return ok({ ok: true }); }
    if (is('POST', /^\/api\/conversations\/([^/]+)\/messages$/)) {
      const b = (body ?? {}) as Record<string, unknown>;
      const result = await conversations.send(id(), b['content'], b['position']);
      return ok(result, result.error ? 502 : 201);
    }

    // --- impostazioni, agenti, meteo ------------------------------------------------------------------------------
    if (is('GET', /^\/api\/settings$/)) return ok(await settingsRepo.get());
    if (is('PUT', /^\/api\/settings$/)) {
      const saved = await settingsRepo.update(body);
      weather.setEnabled(saved.weatherEnabled);
      return ok(saved);
    }
    if (is('GET', /^\/api\/agents$/)) return ok(await agentsReport());
    if (is('GET', /^\/api\/weather$/)) return ok({ forced: weather.forcedCondition, current: await weather.current(), conditions: CONDITIONS });
    if (is('POST', /^\/api\/weather$/)) {
      const b = (body ?? {}) as { condition?: unknown; temperature?: unknown };
      if (b.condition === null) weather.override(null);
      else if (typeof b.condition === 'string' && (CONDITIONS as readonly string[]).includes(b.condition)) {
        weather.override(b.condition as Condition, typeof b.temperature === 'number' ? b.temperature : 12);
      } else throw new BotError(400, `condition: una tra ${CONDITIONS.join(', ')} oppure null`);
      return ok({ forced: weather.forcedCondition, current: await weather.current() });
    }
    return null;
  }

  /** Gli agenti con i tempi VERI misurati sulle battute già prodotte, i modelli installati e le impostazioni attive. */
  async function agentsReport() {
    const settings = await settingsRepo.get();
    const recent = await store.messages.find({ role: 'bot', debug: { $exists: true } }).sort({ at: -1 }).limit(300).toArray();
    const byStep = new Map<string, number[]>();
    for (const msg of recent) for (const s of msg.debug?.steps ?? []) byStep.set(stepKind(s.step), [...(byStep.get(stepKind(s.step)) ?? []), s.ms]);
    const stat = (xs: number[] | undefined) => (xs && xs.length ? { runs: xs.length, avgMs: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), maxMs: Math.max(...xs) } : null);
    const withIssues = recent.filter((m) => (m.debug?.issues.length ?? 0) > 0).length;

    let installed: string[] = config.provider === 'openrouter' ? [config.model] : [];
    if (config.provider === 'ollama') try {
      const res = await fetch(new URL('/api/tags', config.ollamaUrl), { signal: AbortSignal.timeout(2000) });
      const data = (await res.json()) as { models?: { name?: string; capabilities?: string[] }[] };
      installed = (data.models ?? []).filter((x) => !x.capabilities || x.capabilities.includes('completion') || x.capabilities.includes('embedding')).flatMap((x) => (x.name ? [x.name] : [])).sort();
    } catch (error: unknown) {
      logger.warn('Elenco modelli non disponibile', { error: error instanceof Error ? error.message : String(error) });
    }
    return {
      models: { chat: settings.model && (config.provider === 'ollama' || settings.model.includes('/')) ? settings.model : config.model, chatFromEnv: settings.model === null, embed: config.embedModel, installed },
      pipeline: settings.pipeline,
      agents: AGENTS.map((a) => ({ ...a, enabled: a.switch ? !!settings.pipeline[a.switch] : true, stats: stat(byStep.get(a.id)) })),
      sample: { messages: recent.length, withIssues, avgTotalMs: recent.length ? Math.round(recent.reduce((a, m) => a + (m.debug?.totalMs ?? 0), 0) / recent.length) : null },
    };
  }

  return { handle, shutdown: () => queue.clear() };
}
