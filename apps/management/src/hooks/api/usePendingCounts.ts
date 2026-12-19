/**
 * Code di lavoro del pannello (cosa aspetta un intervento), in un solo punto.
 *
 * Alimenta i badge della Sidebar e le card della Dashboard. Ogni conteggio parte solo se
 * l'utente ha il permesso della voce di menu corrispondente; una chiamata fallita dà `undefined`
 * (nessun numero), mai 0: «0 in coda» e «non lo so» non sono la stessa cosa.
 * Le chiavi sono quelle delle pagine (`characterKeys.list`, `['tickets','dashboard','stats']`,
 * `moderationKeys`), così la cache è condivisa e l'approvazione di un personaggio aggiorna il badge.
 */

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import * as characterAPI from '@/lib/api/characters';
import { getLibrarianQuestionStats } from '@/lib/api/librarianQuestions';
import { moderationAPI } from '@/lib/api/moderation';
import { characterKeys } from '@/hooks/api/useCharacters';
import { usePermissionsStore } from '@/store/permissionsStore';
import type { CharacterListParams } from '@/types/api/Character';

/** Rilettura periodica: la quota di richieste del tunnel è limitata (vedi ManagementLayout). */
const REFRESH_MS = 120_000;
const STALE_MS = 60_000;

/** Stessa forma di `character-pending.tsx`, ma una riga sola: serve solo `pagination.totalItems`. */
const PENDING_CHARACTERS_PARAMS: CharacterListParams = { page: 1, pageSize: 1, status: 'pending' };

/** Chiave = `key` della voce in `NAV_ITEMS`. */
export type PendingCounts = Partial<Record<
  | 'characters-pending'
  | 'tickets-list'
  | 'documents-librarian'
  | 'chat-moderation'
  | 'forum-moderation',
  number
>>;

const queryOptions = { staleTime: STALE_MS, refetchInterval: REFRESH_MS, retry: 1 } as const;

export function usePendingCounts(): PendingCounts {
  const hasPermission = usePermissionsStore((s) => s.hasPermission);

  const characters = useQuery({
    queryKey: characterKeys.list(PENDING_CHARACTERS_PARAMS),
    queryFn: () => characterAPI.getCharacters(PENDING_CHARACTERS_PARAMS),
    enabled: hasPermission('characters.detail.approve'),
    ...queryOptions,
  });

  const tickets = useQuery({
    queryKey: ['tickets', 'dashboard', 'stats'],
    queryFn: async () => {
      const response = await api.get<{ openCount?: number }>('/admin/tickets/stats');
      return response.data;
    },
    enabled: hasPermission('tickets.view_stats'),
    ...queryOptions,
  });

  const librarian = useQuery({
    queryKey: ['admin', 'librarian-questions', 'stats'],
    queryFn: getLibrarianQuestionStats,
    enabled: hasPermission('librarian.questions.manage'),
    ...queryOptions,
  });

  const chatAlerts = useQuery({
    queryKey: ['moderationAlerts', 'stats', 'chat'],
    queryFn: () => moderationAPI.getStats('chat'),
    enabled: hasPermission('chat.view_moderation'),
    ...queryOptions,
  });

  const forumAlerts = useQuery({
    queryKey: ['moderationAlerts', 'stats', 'forum'],
    queryFn: () => moderationAPI.getStats('forum'),
    enabled: hasPermission('forum.manage'),
    ...queryOptions,
  });

  return {
    'characters-pending': characters.data?.pagination?.totalItems,
    'tickets-list': typeof tickets.data?.openCount === 'number' ? tickets.data.openCount : undefined,
    'documents-librarian': librarian.data?.status?.pending,
    'chat-moderation': chatAlerts.data?.pending,
    'forum-moderation': forumAlerts.data?.pending,
  };
}
