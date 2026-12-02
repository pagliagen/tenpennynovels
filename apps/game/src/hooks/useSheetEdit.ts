/** Scritture del master sulla scheda: dopo ognuna si rileggono scheda, punti e inventario */
'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api/client';

export interface SheetWrite {
  method: 'patch' | 'put';
  /** Sotto /game/characters/:id/ */
  path: string;
  body: Record<string, unknown>;
}

export function useSheetEdit(characterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ method, path, body }: SheetWrite) =>
      apiClient.request({ method, url: `/game/characters/${characterId}/${path}`, data: body }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['character-sheet', characterId] }),
        queryClient.invalidateQueries({ queryKey: ['character', characterId], refetchType: 'all' })
      ])
  });
}
