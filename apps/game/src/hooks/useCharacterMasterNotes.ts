/**
 * Character Master Notes Hooks
 *
 * Note libere scritte dal master su un personaggio, incluse le note "Danni"
 * (danni fisici e mentali) — tab Note Master della scheda.
 *
 * @module hooks/useCharacterMasterNotes
 */

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

/**
 * `api.get/post` spogliano solo l'involucro axios: il body resta quello del
 * backend, `successResponse(payload)` → `{ success, data: payload, timestamp }`.
 * Va quindi letto `.data`, non il payload direttamente.
 */
async function unwrap<T>(promise: Promise<{ data: T }>): Promise<T> {
  const result = await promise;
  return result.data;
}

export type DamageType = 'physical' | 'mental';

export type MasterNoteInput =
  | { category: 'general'; title: string; noteDate: string; content: string; isPublic: boolean }
  | { category: 'damage'; damageType: DamageType; content: string; isPublic: boolean };

export interface MasterNote {
  _id: string;
  characterId: string;
  authorId: string;
  authorName: string;
  category: 'general' | 'damage';
  title?: string;
  noteDate?: string;
  damageType?: DamageType;
  content: string;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export function useMasterNotes(characterId: string | undefined, category?: 'general' | 'damage') {
  return useQuery({
    queryKey: ['character', characterId, 'master-notes', category ?? 'all'],
    queryFn: () => {
      const qs = category ? `?category=${category}` : '';
      return unwrap(api.get<{ data: { notes: MasterNote[] } }>(`/game/characters/${characterId}/master-notes${qs}`));
    },
    enabled: !!characterId
  });
}

/** Crea (senza `noteId`) o modifica una nota */
export function useSaveMasterNote(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ noteId, input }: { noteId?: string; input: MasterNoteInput }) => {
      const base = `/game/characters/${characterId}/master-notes`;
      return unwrap(noteId
        ? api.patch<{ data: { note: MasterNote } }>(`${base}/${noteId}`, input)
        : api.post<{ data: { note: MasterNote } }>(base, input));
    },
    // L'elenco è smontato mentre il form è aperto e l'app ha refetchOnMount: false
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'master-notes'], refetchType: 'all' })
  });
}

export function useDeleteMasterNote(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => unwrap(api.delete<{ data: { _id: string } }>(`/game/characters/${characterId}/master-notes/${noteId}`)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'master-notes'] })
  });
}
