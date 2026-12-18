/**
 * Newspaper API Client
 *
 * Notizie del giornale valide adesso (max 6, le più recenti per prima). Il backend decide
 * quali sono attive: il client non ricontrolla le date.
 *
 * @module lib/api/newspaper
 */

import { api } from './client';

export interface NewspaperNews {
  _id: string;
  text: string;
  startsAt: string;
  endsAt: string | null;
}

export const newspaperApi = {
  /** GET /game/newspaper */
  async getActive(): Promise<NewspaperNews[]> {
    const response = await api.get<{ list?: NewspaperNews[] }>('/game/newspaper');
    return response.list ?? [];
  },
};
