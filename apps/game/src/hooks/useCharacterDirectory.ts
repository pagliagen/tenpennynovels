/**
 * useCharacterDirectory
 *
 * Anagrafe: personaggi approvati, a pagine, filtrati per lettera iniziale del
 * nome e per parole cercate in nome, cognome e prestavolto (filtri applicati dal backend).
 *
 * @module hooks/useCharacterDirectory
 */

import { useInfiniteQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

export const DIRECTORY_PAGE_SIZE = 30;

export interface CharacterDirectoryEntry {
  _id: string;
  name: string;
  surname: string;
  avatar?: string;
  prestavolto?: string;
  /** ISO, ultima attività del personaggio (non il login dell'utente) */
  lastActive: string | null;
}

interface CharacterDirectoryPage {
  characters: CharacterDirectoryEntry[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface CharacterDirectoryFilters {
  /** Una lettera A-Z */
  initial?: string;
  search?: string;
}

export function useCharacterDirectory(filters: CharacterDirectoryFilters = {}) {
  const { initial = '', search = '' } = filters;

  return useInfiniteQuery({
    queryKey: ['character-directory', 'list', { initial, search }],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam), pageSize: String(DIRECTORY_PAGE_SIZE) });
      if (initial) params.append('initial', initial);
      if (search.trim()) params.append('search', search.trim());

      const response = await api.get<{ data: CharacterDirectoryPage }>(
        `/game/characters/directory?${params.toString()}`
      );
      return response.data;
    },
    getNextPageParam: (last) => (last.pagination.page < last.pagination.totalPages ? last.pagination.page + 1 : undefined),
    staleTime: 30_000,
  });
}
