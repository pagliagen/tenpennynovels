import type { BotKnowledge, KnownPlace } from '../bot/knowledge';
import type { Place } from './types';
import { buildChain, byProximity, proximity, type HierarchyNode } from './proximity';

const MAX_PLACES = 5;
const MAX_DESCRIPTION_CHARS = 220;

export interface PlaceQuery {
  tags: string[];
  /** Nome (o parte del nome) di un luogo di cui si chiede. */
  name?: string | undefined;
  fromLocationId: string;
  /** Distretti che il bot conosce bene oltre al proprio. */
  knownDistricts: string[];
}

/**
 * I luoghi che il bot può nominare: solo foglie, ordinate per vicinanza a dove si trova. Un luogo riservato non è qui
 * (non è mai stato copiato): il confine di riservatezza sta in `sync/filters.ts`, non in questa funzione.
 */
export function findPlaces(all: readonly Place[], query: PlaceQuery): KnownPlace[] {
  const name = query.name?.trim().toLowerCase();
  const wantsName = !!name && name.length >= 3;
  if (query.tags.length === 0 && !wantsName) return [];

  const nodes = new Map<string, HierarchyNode>(
    all.filter((p) => p.level === 'district' || p.level === 'quartiere').map((p) => [p._id, { name: p.name, level: p.level, parent: p.parentId ?? undefined }]),
  );
  const origin = all.find((p) => p._id === query.fromLocationId);
  const fromChain = buildChain(origin?.parentId ?? undefined, nodes);

  return all
    .filter((p) => p.level === 'location' && (p.tags.some((t) => query.tags.includes(t)) || (wantsName && p.name.toLowerCase().includes(name!))))
    .map((p): KnownPlace => {
      const chain = buildChain(p.parentId ?? undefined, nodes);
      return {
        name: p.name,
        district: chain.district?.name ?? null,
        quartiere: chain.quartiere?.name ?? null,
        description: p.description.length > MAX_DESCRIPTION_CHARS ? `${p.description.slice(0, MAX_DESCRIPTION_CHARS).trim()}…` : p.description,
        tags: p.tags,
        proximity: proximity(fromChain, chain, query.knownDistricts),
        isCurrent: p._id === query.fromLocationId,
      };
    })
    .sort(byProximity)
    .slice(0, MAX_PLACES);
}

/** Avviso e curiosità del luogo in cui si trova il bot: nient'altro del luogo arriva al modello. */
export function hereInfo(all: readonly Place[], locationId: string): NonNullable<BotKnowledge['here']> {
  const place = all.find((p) => p._id === locationId);
  return { notice: place?.notice ?? null, curiosities: (place?.curiosities ?? []).map((c) => ({ quote: c.quote, reference: c.reference })) };
}
