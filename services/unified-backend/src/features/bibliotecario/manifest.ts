import type { FeatureManifest } from '@core/features/types';
import { onSearchStream } from './extensions/searchStream';
import { onSearchCapabilities } from './extensions/searchCapabilities';
import adminRoutes from './routes/admin';

/**
 * Si aggancia a documents.search.stream/capabilities. Spento di default in
 * produzione (keeper_qa_enabled=false).
 *
 * Archivio delle domande (`/admin/librarian-questions`): ogni domanda fatta con il
 * Bibliotecario acceso viene registrata con la risposta data e la valuta chi gestisce i
 * documenti (valida / non valida). `gated: false` perché lo si legge anche a flag spento.
 *
 * dependsOn: ['documenti'] — le sezioni collegate a mano a una domanda si leggono e si cercano da `documenti/api`
 * (`resolvePublicSections`, `searchPublicSections`: solo documenti pubblici).
 */
export const bibliotecario: FeatureManifest = {
  key: 'bibliotecario',
  title: 'Bibliotecario',
  description: 'Risposte AI sui documenti tramite RAG',
  flag: {
    configKey: 'keeper_qa_enabled',
    section: 'ai_features',
    default: false,
    label: 'Bibliotecario (Q&A documenti)',
  },
  dependsOn: ['documenti'],
  routes: [
    { scope: 'admin', path: '/librarian-questions', router: adminRoutes, gated: false },
  ],
  extensions: (reg) => {
    reg.hook('documents.search.stream', onSearchStream);
    reg.filter('documents.search.capabilities', onSearchCapabilities);
  },
};
