import type { NewsItem } from './types';

export type NewsStatus = 'scheduled' | 'active' | 'expired';

/** Inizio incluso, fine esclusa; senza fine la notizia non scade. */
export function newsStatus(item: Pick<NewsItem, 'startsAt' | 'endsAt'>, now: Date): NewsStatus {
  if (item.startsAt.getTime() > now.getTime()) return 'scheduled';
  if (item.endsAt && item.endsAt.getTime() <= now.getTime()) return 'expired';
  return 'active';
}
