/**
 * Guardaroba del personaggio. Gli abiti arrivano con la scheda
 * (`useCharacterSheetData`): qui ci sono solo le scritture.
 */
'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api/client';

export interface OutfitDraft {
  /** Assente per un abito nuovo */
  outfitId?: string;
  name: string;
  description: string;
  file?: File;
}

function useWardrobeMutation<T>(characterId: string, run: (base: string, input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => run(`/game/characters/${characterId}/wardrobe`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character-sheet', characterId] })
  });
}

export function useSaveOutfit(characterId: string) {
  return useWardrobeMutation(characterId, (base, { outfitId, name, description, file }: OutfitDraft) => {
    const form = new FormData();
    form.append('name', name);
    form.append('description', description);
    if (file) form.append('file', file);
    return apiClient.request({
      method: outfitId ? 'PATCH' : 'POST',
      url: outfitId ? `${base}/${outfitId}` : base,
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  });
}

export function useWearOutfit(characterId: string) {
  return useWardrobeMutation(characterId, (base, outfitId: string) => apiClient.post(`${base}/${outfitId}/wear`));
}

export function useRemoveOutfit(characterId: string) {
  return useWardrobeMutation(characterId, (base, outfitId: string) => apiClient.delete(`${base}/${outfitId}`));
}
