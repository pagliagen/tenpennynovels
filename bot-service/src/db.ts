import { MongoClient, type Collection, type Db } from 'mongodb';
import type { BotDoc, ChatMessage, Conversation, Settings } from './chat/types';
import type { LoreSection, NewsItem, Person, Place, SyncRun } from './world/types';

/** Il database del servizio: tutto ciò che sa e tutto ciò che ricorda sta qui, e solo qui. */
export interface Store {
  client: MongoClient;
  db: Db;
  places: Collection<Place>;
  people: Collection<Person>;
  news: Collection<NewsItem>;
  lore: Collection<LoreSection>;
  syncRuns: Collection<SyncRun>;
  bots: Collection<BotDoc>;
  conversations: Collection<Conversation>;
  messages: Collection<ChatMessage>;
  settings: Collection<Settings>;
}

export async function connectStore(uri: string): Promise<Store> {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db();
  const store: Store = {
    client,
    db,
    places: db.collection<Place>('places'),
    people: db.collection<Person>('people'),
    news: db.collection<NewsItem>('news'),
    lore: db.collection<LoreSection>('lore'),
    syncRuns: db.collection<SyncRun>('sync_runs'),
    bots: db.collection<BotDoc>('bots'),
    conversations: db.collection<Conversation>('conversations'),
    messages: db.collection<ChatMessage>('messages'),
    settings: db.collection<Settings>('settings'),
  };
  await store.places.createIndex({ parentId: 1 });
  await store.places.createIndex({ tags: 1 });
  await store.syncRuns.createIndex({ startedAt: -1 });
  await store.conversations.createIndex({ updatedAt: -1 });
  await store.conversations.createIndex({ botId: 1 });
  await store.messages.createIndex({ conversationId: 1, at: 1 });
  return store;
}
