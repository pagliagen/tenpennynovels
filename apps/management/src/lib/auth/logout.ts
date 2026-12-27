/**
 * Logout dal pannello.
 *
 * Il cookie `auth_token` è unico per tutti i siti (`.tenpennynovels.com`): uscire da qui chiude
 * la sessione anche su landing e gioco, e `/auth/logout` invalida le sessioni dei personaggi in Redis.
 * `authStore.logout()` da solo azzera solo lo stato locale: il cookie resta e la landing rimanderebbe dentro.
 */

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/queryClient';
import { logger } from '@common/logger';
import { useAuthStore } from '@/store/authStore';

export async function logoutEverywhere(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } catch (error) {
    // Il cookie può restare: la landing lo mostrerà ancora loggato. Si va comunque via, ma lo si registra.
    logger.error('[Logout] chiamata /auth/logout fallita', { error });
  }
  try {
    sessionStorage.removeItem('character_session_id');
  } catch {
    /* sessionStorage non disponibile: nulla da pulire */
  }
  queryClient.clear();
  useAuthStore.getState().logout(); // azzera lo stato e porta alla landing
}
