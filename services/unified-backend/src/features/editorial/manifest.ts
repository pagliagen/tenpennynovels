import type { FeatureManifest } from '@core/features/types';
import adminRoutes from './routes/admin';
import aiRoutes from './routes/ai';

/**
 * Strumenti editoriali del gestionale che NON usano un modello: sempre attivi, anche in produzione.
 * Per ora la revisione di canone (`GET /admin/editorial/canon-check`): regole deterministiche in sola
 * lettura su documenti, sottotipi e location.
 *
 * Il flag d'ambiente vale solo per le funzioni con l'AI: vedi `editorialAi` sotto.
 *
 * dependsOn: ['documenti'] — i documenti pubblici da rivedere (`readDocumentsForReview`).
 */
export const editorial: FeatureManifest = {
  key: 'editorial',
  title: 'Editoriale',
  description: 'Revisione di canone su documenti, sottotipi e location (regole deterministiche)',
  dependsOn: ['documenti'],
  routes: [{ scope: 'admin', path: '/editorial', router: adminRoutes }],
};

/**
 * Funzioni editoriali che usano il modello (descrizioni SEO, suggerimenti per le location). Sono attive SOLO se
 * `ENABLE_IA_EDITORIAL=true` **e** il modello è disponibile (chiave e credito, `core/ai` → embeddings-worker):
 * la variabile dice «l'AI è abilitata», il controllo dice «c'è davvero». Altrimenti le route AI rispondono 404,
 * `GET /admin/system/feature-flags` dà `editorialAiEnabled: false` e nel gestionale restano i soli campi manuali.
 * I suggerimenti per le location non salvano mai da soli; la descrizione SEO si genera su richiesta e si salva
 * solo se supera tutti i controlli. Stesso schema di `fineSessione`.
 */
export const editorialAi: FeatureManifest = {
  key: 'editorialAi',
  title: 'Editoriale con AI',
  description: 'Bozze di contenuti con il modello (ENABLE_IA_EDITORIAL=true e credito disponibile)',
  // Come `editorial`: l'ambientazione pubblica da cui ancorare le bozze. Il checker di confini legge un solo
  // dependsOn per directory (l'ultimo): vanno tenuti uguali.
  dependsOn: ['documenti'],
  flag: { source: 'env', envVar: 'ENABLE_IA_EDITORIAL', label: 'Editoriale con AI (ENABLE_IA_EDITORIAL)', requiresAiService: 'llm' },
  routes: [{ scope: 'admin', path: '/editorial/ai', router: aiRoutes }],
};
