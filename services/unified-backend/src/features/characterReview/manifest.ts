import type { FeatureManifest } from '@core/features/types';
import adminRoutes from './routes/admin';

/**
 * Analisi AI di un personaggio in attesa di approvazione («Analizza con AI» nel gestionale): spunti di verifica per lo
 * staff su coerenza fra occupazione, storia, istruzione e ambientazione vittoriana. Mai un verdetto e nessun effetto sul
 * personaggio. Il modello legge solo testo (niente statistiche); età, date e scheda scarna li controlla il codice.
 *
 * Attiva SOLO se `ENABLE_IA_CHARACTER_REVIEW=true` **e** il modello è disponibile (chiave e credito, `core/ai`):
 * altrimenti le rotte rispondono 404 e il gestionale non mostra l'azione. Flag a parte da `editorialAi`: spegnerla
 * non tocca le descrizioni SEO e viceversa.
 *
 * dependsOn: ['occupazioni'] — il nome e la descrizione dell'occupazione del personaggio.
 */
export const characterReview: FeatureManifest = {
  key: 'characterReview',
  title: 'Analisi AI dei personaggi',
  description: 'Spunti di verifica per lo staff sui personaggi in attesa (ENABLE_IA_CHARACTER_REVIEW=true e credito disponibile)',
  dependsOn: ['occupazioni'],
  flag: { source: 'env', envVar: 'ENABLE_IA_CHARACTER_REVIEW', label: 'Analisi AI dei personaggi (ENABLE_IA_CHARACTER_REVIEW)', requiresAiService: 'llm' },
  routes: [{ scope: 'admin', path: '/character-review', router: adminRoutes }],
};
