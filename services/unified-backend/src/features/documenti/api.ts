/**
 * Barrel pubblico della feature. Espone EmbeddingService (puro proxy HTTP
 * verso embeddings-worker, nessuna logica di dominio da isolare in wrapper
 * dedicati — a differenza dei wrapper di economia/corporazioni per oggetti,
 * Fase 6.4): tutti e 3 i metodi rimasti dopo lo scarto del codice morto
 * servono a consumer esterni reali (ChatController.ts, forum/ForumController.ts
 * — non feature, la regola "solo tramite api.ts" del boundary checker vale
 * per qualunque file esterno — e fineSessione/ChatSceneService.ts, che è una
 * feature e la referenzia via dependsOn: ['documenti']).
 */
export { EmbeddingService } from './services/EmbeddingService';

/** Ambientazione pubblica per chi non è un giocatore (bot dei PNG): default-deny sul tipo e sulla pubblicazione. */
export { searchPublicLore } from './services/PublicLoreSearch';
export type { LorePassage } from './services/PublicLoreSearch';

/** Sezioni pubbliche scelte a mano (archivio delle domande del Bibliotecario): risoluzione e ricerca, default-deny. */
export { resolvePublicSections, searchPublicSections } from './services/PublicSections';
export type { PublicSection, SectionChoice, SectionRef } from './services/PublicSections';

/**
 * Il testo di gioco dentro l'ambientazione (frasi per giocatori): chi riusa l'ambientazione per far parlare il
 * mondo (bot dei PNG, bozze editoriali) lo toglie con `stripGameMeta`.
 */
export { stripGameMeta, mentionsGameMeta } from './utils/gameMeta';

/** Lettura in sola lettura dei documenti pubblici per la revisione editoriale (features/editorialAi). */
export { readDocumentsForReview, htmlToPlainText } from './services/DocumentReviewReader';
export type { ReviewDocumentRow, ReviewSubtypeRow } from './services/DocumentReviewReader';

/** Descrizione SEO: lettura di titolo+testo dei documenti pubblici e salvataggio (usati da features/editorial). */
export { readDocumentForSeo, saveSeoDescription } from './services/DocumentSeoService';
export type { SeoSource } from './services/DocumentSeoService';

/**
 * Tipi documento: sorgente unica in constants/documentTypes.ts, riesposta qui
 * perché serve fuori dalla feature (tipi del gestionale, SitemapService). Sono
 * costanti e type guard senza dipendenze, non logica di dominio: farle passare
 * dal barrel evita sia la duplicazione della union sia un boundary-allow per
 * ogni consumer.
 */
export {
  PUBLIC_DOCUMENT_TYPES,
  RESTRICTED_DOCUMENT_TYPES,
  ALL_DOCUMENT_TYPES,
  PUBLIC_DOCUMENT_TYPE_LIST,
  ALL_DOCUMENT_TYPE_LIST,
  isDocumentType,
  isPublicDocumentType,
  isRestrictedDocumentType,
} from './constants/documentTypes';
export type {
  DocumentType,
  PublicDocumentType,
  RestrictedDocumentType,
} from './constants/documentTypes';

/** Estratto di una sezione per il contesto del modello (Bibliotecario): tutta, o una finestra attorno alla corrispondenza. */
export { excerptAround, SECTION_CONTEXT_CHARS } from './utils/sectionExcerpt';
