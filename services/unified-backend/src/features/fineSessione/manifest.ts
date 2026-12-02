import type { FeatureManifest } from '@core/features/types';
import gameRoutes from './routes/game';
import adminRoutes from './routes/admin';

/**
 * Raggruppamento della chat "standard" di una location in scene: una aperta per location, chiusa dal cron
 * dopo 60' di silenzio, copiata in una versione personale per ogni partecipante. Il riassunto AI nasce solo
 * quando un partecipante apre la giocata; un moderatore può dividere le scene dal gestionale.
 *
 * Niente flag: il cron di chiusura deve girare sempre (gate statico `appConfig.features.sceneClosing` in
 * server.ts) e l'AI c'è se il modello è disponibile (`core/ai`), senza interruttori propri.
 *
 * Il cron `sceneClosing` sta dentro la feature (services/sceneClosingCron.ts): api.ts lo ri-esporta per il
 * side-effect, server.ts lo importa dinamicamente da lì.
 *
 * routes[].path lato game è '/' (il router interno ha già path assoluti `/characters/:characterId/chat-scenes...`).
 */
export const fineSessione: FeatureManifest = {
  key: 'fineSessione',
  title: 'Fine sessione',
  description: 'Scene di chat con chiusura automatica, copie personali, riassunto AI su richiesta e divisione dal gestionale',
  routes: [
    { scope: 'game', path: '/', router: gameRoutes },
    { scope: 'admin', path: '/chat-scenes', router: adminRoutes },
  ],
};
