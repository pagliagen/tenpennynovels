/**
 * Barrel pubblico della feature. Il bot (botChat) legge le notizie attive per «cosa si dice in città»:
 * solo testo di notizie valide adesso, mai bozze né programmate.
 */
export { listActiveNews, MAX_ACTIVE_NEWS } from './services/NewspaperService';
export type { ActiveNews } from './services/NewspaperService';
