import type { LoreSection, NewsItem, Person, Place, PlaceLevel } from '../world/types';
import { mentionsGameMeta, stripGameMeta } from './gameMeta';

/**
 * Qui sta TUTTA la riservatezza: dalla sorgente passa solo ciò che il bot può già vedere, per default-deny.
 * Una whitelist di campi (mai «tutto meno questi»): un campo nuovo nella sorgente non arriva finché non lo si elenca.
 */

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const id = (v: unknown): string => String(v);

type Doc = Record<string, unknown>;

const LEVELS: readonly PlaceLevel[] = ['root', 'district', 'quartiere', 'location'];

/** Un luogo entra solo se è visibile e non privato (mai l'esistenza di un luogo riservato). */
export function isPublicPlace(doc: Doc): boolean {
  const settings = (doc['settings'] ?? {}) as Doc;
  return settings['visible'] === true && settings['private'] !== true && LEVELS.includes(doc['locationLevel'] as PlaceLevel);
}

export function toPlace(doc: Doc): Place {
  const curiosities = Array.isArray(doc['curiosities']) ? (doc['curiosities'] as Doc[]) : [];
  return {
    _id: id(doc['_id']),
    name: str(doc['name']) ?? '',
    slug: str(doc['slug']) ?? '',
    description: str(doc['description']) ?? '',
    level: doc['locationLevel'] as PlaceLevel,
    parentId: doc['parentLocation'] ? id(doc['parentLocation']) : null,
    tags: Array.isArray(doc['tags']) ? (doc['tags'] as unknown[]).filter((t): t is string => typeof t === 'string') : [],
    notice: str(doc['notice']) ?? null,
    // Solo citazione (testo semplice) e riferimento: né l'HTML né gli altri campi.
    curiosities: curiosities
      .map((c) => ({ quote: str(c['quote']) ?? '', reference: str(c['reference']) ?? '' }))
      .filter((c) => c.quote),
  };
}

/** Solo personaggi approvati: una bozza non è «una persona che si vede in giro». */
export function isPublicPerson(doc: Doc): boolean {
  return doc['playerStatus'] === 'approved';
}

/** Whitelist esplicita: età reale, data di nascita, background, note e campi riservati non entrano mai. */
export function toPerson(doc: Doc): Person {
  const out: Person = { _id: id(doc['_id']), name: str(doc['name']) ?? '', surname: str(doc['surname']) ?? '' };
  const gender = doc['gender'];
  if (gender === 'male' || gender === 'female') out.gender = gender;
  const age = doc['apparentAge'];
  if (typeof age === 'number' && Number.isFinite(age)) out.apparentAge = age;
  for (const key of ['physicalDescription', 'publicDescription', 'height', 'hairColor', 'eyeColor', 'visibleMarks'] as const) {
    const value = str(doc[key]);
    if (value) out[key] = value;
  }
  return out;
}

export function toNews(doc: Doc): NewsItem | null {
  const text = str(doc['text']);
  const startsAt = doc['startsAt'];
  if (!text || !(startsAt instanceof Date)) return null;
  const endsAt = doc['endsAt'];
  return { _id: id(doc['_id']), text, startsAt, endsAt: endsAt instanceof Date ? endsAt : null };
}

/** Il documento è lore pubblica: del tipo giusto, pubblicato, visibile, non eliminato. */
export function isPublicLoreDocument(doc: Doc): boolean {
  return doc['type'] === 'ambientazione' && doc['isPublic'] === true && doc['isDraft'] !== true && doc['visible'] !== false && !doc['deletedAt'];
}

/** Un frammento più corto è una frase, non una risposta. */
export const MIN_LORE_CHARS = 80;

export interface RawChunk { documentId: string; slug: string; heading: string; splitIndex: number; order: number; content: string }

/** Ricompone le sezioni spezzate (stesso documento + slug, per `splitIndex`) e toglie il testo che parla del gioco. */
export function buildLoreSections(docs: { _id: string; title: string }[], chunks: RawChunk[]): { sections: Omit<LoreSection, 'embedding' | 'embedModel'>[]; excluded: number } {
  const titleOf = new Map(docs.map((d) => [d._id, d.title]));
  const groups = new Map<string, RawChunk[]>();
  for (const c of chunks) {
    if (!titleOf.has(c.documentId)) continue;
    const key = `${c.documentId}::${c.slug}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const sections: Omit<LoreSection, 'embedding' | 'embedModel'>[] = [];
  let excluded = 0;
  for (const [key, parts] of groups) {
    const ordered = [...parts].sort((a, b) => a.splitIndex - b.splitIndex);
    const first = ordered[0]!;
    // Se è il TITOLO a parlare del gioco («Campagna e ritmo di gioco», «PvE e PvP») la sezione è per i giocatori: il testo
    // può non usare nessuna parola-spia, e lo si vede solo da qui.
    if (mentionsGameMeta(first.heading) || mentionsGameMeta(titleOf.get(first.documentId)!)) { excluded++; continue; }
    const text = stripGameMeta(ordered.map((p) => p.content).join('\n\n')).replace(/\s+/g, ' ').trim();
    if (text.length < MIN_LORE_CHARS) { excluded++; continue; }
    sections.push({ _id: key, documentId: first.documentId, title: titleOf.get(first.documentId)!, heading: first.heading, text });
  }
  return { sections: sections.sort((a, b) => a._id.localeCompare(b._id)), excluded };
}
