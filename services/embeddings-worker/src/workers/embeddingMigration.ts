/**
 * Migrazione dei vettori quando cambia il modello di embedding o il layout.
 *
 * Un vettore di un modello vecchio, confrontato con la domanda del modello nuovo, dà punteggi
 * senza senso (stessa dimensione, nessun errore): per questo la migrazione non è facoltativa e si
 * fa da sola all'avvio. Lo stato sta in Mongo (`embedding_state`, un solo documento). Riprendibile e
 * idempotente: il marcatore si scrive solo a lavoro accodato, un crash a metà la ripete.
 *
 *  - `document_chunks`: si svuota e si riaccodano tutti i documenti pubblici (il worker rigenera i
 *    pezzi); Mongo ed Elasticsearch non dipendono dal modello.
 *  - `forum_posts` e `chat_messages`: si ricalcola il vettore sul posto (stesso id), senza
 *    ripassare dalla moderazione (che creerebbe avvisi doppi).
 *  - `documents` (vettore per documento, non cercato da nessuno): si svuota.
 */
import crypto from 'crypto';

export interface EmbeddingState {
  model: string;
  /** Layout dei vettori dei documenti (VECTOR_LAYOUT). */
  layout: number;
}

/** Cosa bisogna rifare, dato lo stato salvato e quello voluto. */
export type MigrationPlan = 'none' | 'full';

export function planMigration(saved: Partial<EmbeddingState> | null, wanted: EmbeddingState): MigrationPlan {
  if (!saved) return 'full';
  return saved.model === wanted.model && saved.layout === wanted.layout ? 'none' : 'full';
}

export const forumPostText = (p: { authorCharacterName: string; topicSlug: string; discussionSlug: string; content: string }): string =>
  `${p.authorCharacterName} in ${p.topicSlug}/${p.discussionSlug}: ${p.content}`;

export const chatText = (c: { characterName: string; locationName: string; content: string }): string =>
  `${c.characterName} a ${c.locationName}: ${c.content}`;

/** Tipi indicizzati e filtro dei documenti: stesso criterio di scripts/seeders/seeders/ReindexDocuments.ts. */
export const INDEXED_DOCUMENT_TYPES = ['ambientazione', 'regolamento'];

export function newDocumentEventId(): string {
  return crypto.randomUUID();
}
