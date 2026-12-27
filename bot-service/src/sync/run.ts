import { MongoClient } from 'mongodb';
import { randomUUID } from 'node:crypto';
import type { Store } from '../db';
import type { OllamaEmbedder } from '../shared/embed';
import { logger } from '../shared/logger';
import type { LoreSection, NewsItem, Person, Place, SyncRun } from '../world/types';
import { buildLoreSections, isPublicLoreDocument, isPublicPerson, isPublicPlace, toNews, toPerson, toPlace, type RawChunk } from './filters';

/**
 * L'UNICO punto in cui il servizio tocca una sorgente esterna, e solo in lettura: `find` con proiezione, mai scritture,
 * mai indici, sempre con un tempo massimo. Legge, filtra (`filters.ts`), poi copia nel database del servizio.
 */
const READ_TIMEOUT_MS = 20_000;
const MAX_LORE_TEXT_FOR_EMBEDDING = 6000;
const EMBED_BATCH = 8;

/** I campi che si leggono dalla sorgente: sono già la whitelist, i campi riservati non escono nemmeno dal suo database. */
const PROJECTIONS = {
  locations: { name: 1, slug: 1, description: 1, locationLevel: 1, parentLocation: 1, tags: 1, notice: 1, 'curiosities.quote': 1, 'curiosities.reference': 1, 'settings.visible': 1, 'settings.private': 1 },
  characters: { name: 1, surname: 1, playerStatus: 1, gender: 1, apparentAge: 1, physicalDescription: 1, publicDescription: 1, height: 1, hairColor: 1, eyeColor: 1, visibleMarks: 1 },
  news: { text: 1, startsAt: 1, endsAt: 1 },
  documents: { title: 1, type: 1, isPublic: 1, isDraft: 1, visible: 1, deletedAt: 1 },
  chunks: { documentId: 1, slug: 1, heading: 1, splitIndex: 1, order: 1, content: 1, isActive: 1 },
} as const;

export interface SyncDeps {
  sourceUri: string;
  store: Store;
  embedder: OllamaEmbedder;
}

type Doc = Record<string, unknown>;

export async function runSync(deps: SyncDeps): Promise<SyncRun> {
  const startedAt = new Date();
  const run: SyncRun = { _id: randomUUID(), startedAt, ms: 0, ok: false, counts: { places: 0, people: 0, news: 0, lore: 0 }, excluded: { places: 0, people: 0, lore: 0 }, embedModel: deps.embedder.model };
  const source = new MongoClient(deps.sourceUri, { readPreference: 'secondaryPreferred', appName: 'bot-service-sync' });
  try {
    await source.connect();
    const db = source.db();
    const read = (name: string, filter: Doc, projection: Doc) => db.collection(name).find(filter, { projection, maxTimeMS: READ_TIMEOUT_MS }).toArray() as Promise<Doc[]>;

    const [rawPlaces, rawPeople, rawNews, rawDocs] = await Promise.all([
      read('locations', {}, PROJECTIONS.locations),
      read('characters', {}, PROJECTIONS.characters),
      read('newspaper_items', {}, PROJECTIONS.news),
      read('documents', { type: 'ambientazione' }, PROJECTIONS.documents),
    ]);

    const places: Place[] = rawPlaces.filter(isPublicPlace).map(toPlace);
    const people: Person[] = rawPeople.filter(isPublicPerson).map(toPerson);
    const news: NewsItem[] = rawNews.map(toNews).filter((n): n is NewsItem => n !== null);
    run.excluded.places = rawPlaces.length - places.length;
    run.excluded.people = rawPeople.length - people.length;

    const publicDocs = rawDocs.filter(isPublicLoreDocument).map((d) => ({ _id: String(d['_id']), title: String(d['title'] ?? '') }));
    const rawChunks = publicDocs.length === 0 ? [] : await read('document_chunks', { documentId: { $in: publicDocs.map((d) => d._id) }, isActive: { $ne: false } }, PROJECTIONS.chunks);
    const chunks: RawChunk[] = rawChunks.map((c) => ({
      documentId: String(c['documentId']),
      slug: String(c['slug'] ?? ''),
      heading: String(c['heading'] ?? ''),
      splitIndex: Number(c['splitIndex'] ?? 0),
      order: Number(c['order'] ?? 0),
      content: String(c['content'] ?? ''),
    }));
    const { sections, excluded } = buildLoreSections(publicDocs, chunks);
    run.excluded.lore = excluded;

    // Si calcola TUTTO prima di scrivere: un errore degli embedding non lascia una copia a metà.
    const lore = await embedSections(deps, sections);

    await replaceAll(deps.store.places, places);
    await replaceAll(deps.store.people, people);
    await replaceAll(deps.store.news, news);
    await replaceAll(deps.store.lore, lore);
    run.counts = { places: places.length, people: people.length, news: news.length, lore: lore.length };
    run.ok = true;
  } catch (error: unknown) {
    run.error = error instanceof Error ? error.message : String(error);
    logger.error('Aggiornamento dalla sorgente fallito', { error: run.error });
  } finally {
    await source.close().catch(() => undefined);
    run.ms = Date.now() - startedAt.getTime();
    await deps.store.syncRuns.insertOne(run);
  }
  return run;
}

/** Riusa il vettore di una sezione identica già copiata (stesso testo, stesso modello): ricalcolare costa. */
async function embedSections(deps: SyncDeps, sections: Omit<LoreSection, 'embedding' | 'embedModel'>[]): Promise<LoreSection[]> {
  const existing = new Map((await deps.store.lore.find({}).toArray()).map((s) => [s._id, s]));
  const model = deps.embedder.model;
  const out: LoreSection[] = [];
  const todo: Omit<LoreSection, 'embedding' | 'embedModel'>[] = [];
  for (const s of sections) {
    const old = existing.get(s._id);
    if (old && old.text === s.text && old.heading === s.heading && old.title === s.title && old.embedModel === model) out.push(old);
    else todo.push(s);
  }
  for (let i = 0; i < todo.length; i += EMBED_BATCH) {
    const batch = todo.slice(i, i + EMBED_BATCH);
    const vectors = await deps.embedder.embed(batch.map((s) => `${s.title}\n${s.heading}\n\n${s.text}`.slice(0, MAX_LORE_TEXT_FOR_EMBEDDING)));
    batch.forEach((s, j) => out.push({ ...s, embedding: vectors[j]!, embedModel: model }));
  }
  return out.sort((a, b) => a._id.localeCompare(b._id));
}

async function replaceAll<T extends { _id: string }>(collection: import('mongodb').Collection<T>, docs: T[]): Promise<void> {
  await collection.deleteMany({});
  if (docs.length > 0) await collection.insertMany(docs as never);
}
