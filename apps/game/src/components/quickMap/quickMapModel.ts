/**
 * Mappa rapida: logica pura (niente React), testata con node:test.
 *
 * Parte dall'elenco PIATTO delle location accessibili al personaggio (`locationStore`) e
 * ricostruisce zona → quartiere → location. Zona = livello `district`, quartiere = `quartiere`.
 * Suburbs e Countryside non hanno il livello quartiere: le loro location stanno direttamente
 * sotto la zona e ricevono un quartiere «sintetico» (senza titolo nell'indice).
 */
import type { AccessibleLocation, LocationCuriosity } from '@/types/location';

export interface QuickMapPlace {
  _id: string;
  slug: string;
  name: string;
  description: string;
  positions: { name: string; description?: string | undefined }[];
  hasChat: boolean;
  dangerLabel: string | undefined;
  notice: string | undefined;
}

export interface QuickMapQuarter {
  _id: string;
  name: string;
  description: string;
  /** True per i gruppi creati da noi sotto una zona senza quartieri: nessun titolo nell'indice. */
  synthetic: boolean;
  places: QuickMapPlace[];
}

export interface QuickMapZone {
  _id: string;
  name: string;
  description: string;
  quarters: QuickMapQuarter[];
  /** Curiosità di tutte le location discendenti (zona e quartieri compresi). */
  curiosities: LocationCuriosity[];
}

const bySortOrder = (a: AccessibleLocation, b: AccessibleLocation): number =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'it');

function toPlace(loc: AccessibleLocation): QuickMapPlace {
  return {
    _id: loc._id,
    slug: loc.slug,
    name: loc.name,
    description: loc.description ?? '',
    positions: (loc.positions ?? []).map((p) => ({ name: p.name, description: p.description })),
    hasChat: loc.hasChat,
    dangerLabel: loc.dangerLabel,
    notice: loc.notice?.trim() ? loc.notice.trim() : undefined,
  };
}

export function buildQuickMap(locations: AccessibleLocation[]): QuickMapZone[] {
  const children = new Map<string, AccessibleLocation[]>();
  for (const loc of locations) {
    if (!loc.parentLocation) continue;
    const list = children.get(loc.parentLocation) ?? [];
    list.push(loc);
    children.set(loc.parentLocation, list);
  }
  const kids = (id: string, level: AccessibleLocation['locationLevel']): AccessibleLocation[] =>
    (children.get(id) ?? []).filter((c) => c.locationLevel === level).sort(bySortOrder);

  return locations
    .filter((loc) => loc.locationLevel === 'district')
    .sort(bySortOrder)
    .map((zone): QuickMapZone => {
      const quarterNodes = kids(zone._id, 'quartiere');
      const quarters: QuickMapQuarter[] = quarterNodes.map((q) => ({
        _id: q._id,
        name: q.name,
        description: q.description ?? '',
        synthetic: false,
        places: kids(q._id, 'location').map(toPlace),
      }));
      const direct = kids(zone._id, 'location');
      if (direct.length > 0) {
        quarters.push({ _id: zone._id, name: zone.name, description: '', synthetic: quarterNodes.length === 0, places: direct.map(toPlace) });
      }
      const curiosities = [
        ...(zone.curiosities ?? []),
        ...quarterNodes.flatMap((q) => [...(q.curiosities ?? []), ...kids(q._id, 'location').flatMap((l) => l.curiosities ?? [])]),
        ...direct.flatMap((l) => l.curiosities ?? []),
      ];
      return { _id: zone._id, name: zone.name, description: zone.description ?? '', quarters, curiosities };
    });
}

/** Zona e quartiere che contengono una location (per aprire la mappa dov'è il personaggio). */
export function findPlace(zones: QuickMapZone[], locationId: string | null | undefined):
  { zone: QuickMapZone; quarter: QuickMapQuarter; place: QuickMapPlace } | null {
  if (!locationId) return null;
  for (const zone of zones) {
    for (const quarter of zone.quarters) {
      const place = quarter.places.find((p) => p._id === locationId);
      if (place) return { zone, quarter, place };
    }
  }
  return null;
}

/** Minuscolo, senza accenti, apostrofi tipografici normalizzati: la ricerca li ignora. */
export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'");
}

export type QuickMapHit =
  | { kind: 'quarter'; zoneId: string; quarterId: string; name: string; path: string }
  | { kind: 'place'; zoneId: string; quarterId: string; placeId: string; name: string; path: string };

/**
 * Ricerca su tutta Londra. Un quartiere che corrisponde (insieme alla zona) porta con sé tutte
 * le sue location; altrimenti si cercano i nomi delle singole location.
 */
export function searchQuickMap(zones: QuickMapZone[], query: string): QuickMapHit[] {
  const q = normalizeText(query.trim());
  if (!q) return [];
  const hits: QuickMapHit[] = [];
  for (const zone of zones) {
    for (const quarter of zone.quarters) {
      const quarterMatch = normalizeText(`${zone.name} ${quarter.name}`).includes(q);
      const path = quarter.synthetic ? zone.name : `${zone.name} / ${quarter.name}`;
      if (quarterMatch && !quarter.synthetic) {
        hits.push({ kind: 'quarter', zoneId: zone._id, quarterId: quarter._id, name: quarter.name, path: zone.name });
      }
      for (const place of quarter.places) {
        if (quarterMatch || normalizeText(place.name).includes(q)) {
          hits.push({ kind: 'place', zoneId: zone._id, quarterId: quarter._id, placeId: place._id, name: place.name, path });
        }
      }
    }
  }
  return hits;
}

export const SEARCH_PAGE_SIZE = 11;

export function paginate<T>(items: T[], page: number, size = SEARCH_PAGE_SIZE): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const safe = Math.max(0, Math.min(page, pages - 1));
  return { items: items.slice(safe * size, (safe + 1) * size), page: safe, pages };
}

/** Un testo a paragrafi (righe vuote o a capo) in elenco di paragrafi non vuoti. */
export function toParagraphs(text: string | undefined): string[] {
  return (text ?? '').split(/\n+/).map((p) => p.trim()).filter(Boolean);
}

/** Copia rimescolata (Fisher-Yates); l'originale non si tocca. `random` è iniettabile per i test. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * Mazzo delle curiosità: ogni «↻» pesca la prossima senza ripetere finché il mazzo non finisce.
 * `current` non rientra mai subito nel mazzo rimescolato. `random` è iniettabile per i test.
 */
export function drawCuriosity(
  count: number,
  current: number | null,
  deck: number[],
  random: () => number = Math.random
): { index: number; deck: number[] } {
  if (count <= 0) return { index: -1, deck: [] };
  if (count === 1) return { index: 0, deck: [] };
  let next = deck.filter((i) => i < count && i !== current);
  if (next.length === 0) {
    next = shuffle(Array.from({ length: count }, (_, i) => i).filter((i) => i !== current), random);
  }
  const index = next.pop() as number;
  return { index, deck: next };
}
