import mongoose from 'mongoose';
import Document from '../models/Document';
import { PUBLIC_DOCUMENT_TYPE_LIST } from '../constants/documentTypes';
import type { StoredChunk } from './ChunkLoader';

/** Il testo prima del primo titolo ha slug `intro-content` ma nessun elemento con quell'id nella pagina. */
const INTRO_CHUNK_SLUG = 'intro-content';

export interface SectionRef {
  documentId: string;
  slug: string;
}

export interface PublicSection extends SectionRef {
  title: string;
  /** Titolo della sezione ('' per l'introduzione del documento). */
  heading: string;
  type: string;
  /** Testo intero della sezione (i pezzi di una sezione spezzata sono già ricomposti). */
  text: string;
  fullPath: string;
}

/** Filtro dei documenti che un lettore anonimo può vedere: stesso criterio di `searchPublicLore`. */
const publicDocumentFilter = () => ({
  deletedAt: null,
  isDraft: { $ne: true },
  visible: { $ne: false },
  isPublic: true,
  type: { $in: PUBLIC_DOCUMENT_TYPE_LIST },
});

const fullPathOf = (doc: { type: string; path: string }, slug: string): string =>
  `/${doc.type}/${doc.path}${slug === INTRO_CHUNK_SLUG ? '' : `#${slug}`}`;

async function loadSections(refs: SectionRef[]): Promise<Map<string, StoredChunk[]>> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Database connection not available');
  const chunks = (await db.collection('document_chunks').find({
    $or: refs.map((r) => ({ documentId: r.documentId, slug: r.slug })),
  }).toArray()) as unknown as StoredChunk[];
  const byKey = new Map<string, StoredChunk[]>();
  for (const chunk of chunks) {
    const key = `${chunk.documentId}::${chunk.slug}`;
    byKey.set(key, [...(byKey.get(key) ?? []), chunk]);
  }
  return byKey;
}

/**
 * Risolve sezioni scelte a mano (documentId + slug) in testo e link, **solo se pubbliche**: documento pubblicato,
 * visibile, `isPublic`, di un tipo di `PUBLIC_DOCUMENT_TYPES`. Una sezione che non c'è più, o che non è pubblica
 * (il manuale master mai), viene saltata senza errori: chi chiama confronta le lunghezze.
 */
export async function resolvePublicSections(refs: SectionRef[]): Promise<PublicSection[]> {
  const wanted = refs.filter((r) => mongoose.isValidObjectId(r.documentId) && r.slug);
  if (wanted.length === 0) return [];

  const docs = await Document.find({
    _id: { $in: [...new Set(wanted.map((r) => r.documentId))].map((id) => new mongoose.Types.ObjectId(id)) },
    ...publicDocumentFilter(),
  }).lean();
  const docById = new Map(docs.map((d) => [d._id.toString(), d]));
  const sections = await loadSections(wanted.filter((r) => docById.has(r.documentId)));

  const resolved: PublicSection[] = [];
  for (const ref of wanted) {
    const doc = docById.get(ref.documentId);
    const pieces = sections.get(`${ref.documentId}::${ref.slug}`);
    if (!doc || !pieces?.length) continue;
    const ordered = [...pieces].sort((a, b) => (a.splitIndex ?? 0) - (b.splitIndex ?? 0));
    resolved.push({
      documentId: ref.documentId,
      slug: ref.slug,
      title: doc.title,
      heading: ordered[0]?.heading ?? '',
      type: doc.type,
      text: ordered.map((p) => p.content).join('\n\n'),
      fullPath: fullPathOf(doc, ref.slug),
    });
  }
  return resolved;
}

export interface SectionChoice extends SectionRef {
  title: string;
  heading: string;
  type: string;
  fullPath: string;
}

const normalize = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Elenco per scegliere una sezione da collegare a una domanda, nel gestionale: cerca per titolo del documento o
 * della sezione (almeno 2 caratteri). Solo documenti pubblici (default-deny come sopra).
 */
export async function searchPublicSections(search: string, limit = 40): Promise<SectionChoice[]> {
  const needle = normalize(search.trim());
  if (needle.length < 2) return [];
  const db = mongoose.connection.db;
  if (!db) throw new Error('Database connection not available');

  const docs = await Document.find(publicDocumentFilter(), { title: 1, type: 1, path: 1 }).lean();
  const docById = new Map(docs.map((d) => [d._id.toString(), d]));
  const chunks = (await db.collection('document_chunks')
    .find({ documentId: { $in: [...docById.keys()] }, $or: [{ splitIndex: 0 }, { splitIndex: { $exists: false } }] }, { projection: { documentId: 1, slug: 1, heading: 1 } })
    .toArray()) as unknown as Pick<StoredChunk, 'documentId' | 'slug' | 'heading'>[];

  const choices: SectionChoice[] = [];
  for (const chunk of chunks) {
    const doc = docById.get(String(chunk.documentId));
    if (!doc) continue;
    const heading = chunk.heading ?? '';
    if (!normalize(`${doc.title} ${heading}`).includes(needle)) continue;
    choices.push({ documentId: String(chunk.documentId), slug: chunk.slug, title: doc.title, heading, type: doc.type, fullPath: fullPathOf(doc, chunk.slug) });
  }
  return choices
    .sort((a, b) => a.title.localeCompare(b.title, 'it') || a.heading.localeCompare(b.heading, 'it'))
    .slice(0, limit);
}
