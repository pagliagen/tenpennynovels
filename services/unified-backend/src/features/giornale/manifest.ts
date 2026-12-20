import type { FeatureManifest } from '@core/features/types';
import gameRoutes from './routes/game';
import adminRoutes from './routes/admin';

/**
 * Giornale di Londra: righe di testo con inizio e fine (date REALI, la data di gioco è la
 * reale con anno fisso). Il gioco le mostra come icone sotto «THE VOICES OF LONDON» nella
 * sidebar (tooltip col testo).
 *
 * routes[].path asimmetrico come in corporazioni/tickets: il router game dichiara già
 * '/newspaper' (mount a '/'), quello admin è relativo e riceve il prefisso dal mount.
 */
export const giornale: FeatureManifest = {
  key: 'giornale',
  title: 'Giornale',
  description: 'Notizie di gioco a tempo, mostrate nella sidebar',
  flag: { configKey: 'newspaper_enabled', section: 'system', default: true, label: 'Giornale' },
  routes: [
    { scope: 'game', path: '/', router: gameRoutes },
    { scope: 'admin', path: '/newspaper', router: adminRoutes },
  ],
};
