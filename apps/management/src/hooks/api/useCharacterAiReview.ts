import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as characterReviewAPI from '@/lib/api/characterReview';

export const aiReviewKeys = {
  detail: (id: string) => ['admin', 'character-ai-review', id] as const,
};

/** L'ultima analisi salvata (non chiama il modello). Disattivata se la funzione è spenta. */
export function useStoredAiReview(characterId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: aiReviewKeys.detail(characterId ?? ''),
    queryFn: () => characterReviewAPI.getStoredAiReview(characterId as string),
    enabled: enabled && !!characterId,
    staleTime: 5 * 60 * 1000,
  });
}

/** Analizza e salva; il risultato va in cache a mano (niente invalidate: regola 5 e niente seconda lettura). */
export function useRunAiReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (characterId: string) => characterReviewAPI.runAiReview(characterId).then((review) => ({ characterId, review })),
    onSuccess: ({ characterId, review }) => queryClient.setQueryData(aiReviewKeys.detail(characterId), review),
  });
}
