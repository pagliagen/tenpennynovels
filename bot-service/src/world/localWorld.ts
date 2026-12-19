import type { Store } from '../db';
import type { BotEnvironment } from '../bot/environment';
import type { BotKnowledge, LocationTagOption } from '../bot/knowledge';
import type { Appearance } from '../bot/psyche/types';
import type { OllamaEmbedder } from '../shared/embed';
import { logger } from '../shared/logger';
import { rankLore, selectLore, type BotLore } from './lore';
import { newsStatus } from './news';
import { findPlaces, hereInfo } from './places';
import { placeTagOptions } from './tags';
import type { WeatherSource } from './weather';
import type { World } from './world';

const EMPTY_LORE: BotLore = { covered: false, passages: [] };

/** Il mondo come lo ha copiato questo servizio nel suo database. */
export class LocalWorld implements World {
  constructor(private readonly store: Store, private readonly embedder: OllamaEmbedder, private readonly weather: WeatherSource) {}

  async getAppearance(personId: string): Promise<Appearance | null> {
    const person = await this.store.people.findOne({ _id: personId });
    if (!person) return null;
    const { _id: _id, name: _n, surname: _s, ...appearance } = person;
    return appearance;
  }

  getEnvironment(): Promise<BotEnvironment | null> {
    return this.weather.current();
  }

  async getLocationTags(): Promise<LocationTagOption[]> {
    return placeTagOptions();
  }

  async getKnowledge(params: { tags: string[]; placeName?: string; query?: string; fromLocationId: string; knownDistricts: string[] }): Promise<BotKnowledge | null> {
    const [places, news] = await Promise.all([this.store.places.find({}).toArray(), this.store.news.find({}).toArray()]);
    const now = new Date();
    return {
      places: findPlaces(places, { tags: params.tags, name: params.placeName, fromLocationId: params.fromLocationId, knownDistricts: params.knownDistricts }),
      here: hereInfo(places, params.fromLocationId),
      news: news.filter((n) => newsStatus(n, now) === 'active').map((n) => n.text),
      lore: params.query && params.query.trim().length >= 3 ? await this.lore(params.query.trim()) : EMPTY_LORE,
    };
  }

  /** Se la ricerca per significato non risponde il bot dice «non so», non resta muto. */
  private async lore(query: string): Promise<BotLore> {
    try {
      const [vector] = await this.embedder.embed([query]);
      if (!vector) return EMPTY_LORE;
      return selectLore(rankLore(await this.store.lore.find({}).toArray(), vector));
    } catch (error: unknown) {
      logger.warn('Ricerca nel lore non disponibile', { error: error instanceof Error ? error.message : String(error) });
      return EMPTY_LORE;
    }
  }
}
