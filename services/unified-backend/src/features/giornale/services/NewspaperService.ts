import { NewspaperItem } from '../models/NewspaperItem';
import { activeFilter } from '../utils/newspaperWindow';

/** Quante notizie si mostrano insieme (la sidebar del gioco è stretta). */
export const MAX_ACTIVE_NEWS = 6;

export interface ActiveNews {
  _id: string;
  text: string;
  startsAt: Date;
  endsAt: Date | null;
}

/** Notizie valide adesso, le più recenti per prima. Solo i campi che escono dal gestionale. */
export async function listActiveNews(now: Date = new Date(), limit: number = MAX_ACTIVE_NEWS): Promise<ActiveNews[]> {
  const rows = await NewspaperItem.find(activeFilter(now))
    .sort({ startsAt: -1, _id: -1 })
    .limit(limit)
    .select('text startsAt endsAt')
    .lean();
  return rows.map((r) => ({
    _id: String(r._id),
    text: r.text,
    startsAt: r.startsAt,
    endsAt: r.endsAt ?? null,
  }));
}
