/**
 * useNewspaper Hook
 *
 * Notizie attive del giornale. Niente WebSocket: cambiano di rado, quindi si rilegge ogni
 * 5 minuti e al ritorno sulla scheda. `apps/game` ha `refetchOnMount: false` globale, per questo
 * `staleTime` e `refetchInterval` stanno qui.
 *
 * @module hooks/useNewspaper
 */

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { newspaperApi, type NewspaperNews } from '@/lib/api/newspaper';
import { queryKeys } from '@/lib/api/queryClient';
import { useAuthStore } from '@/store/authStore';

const FIVE_MINUTES = 5 * 60 * 1000;

export function useNewspaper(): UseQueryResult<NewspaperNews[], Error> {
  const hasCharacter = useAuthStore((s) => !!s.selectedCharacter);
  return useQuery({
    queryKey: queryKeys.newspaper.active,
    queryFn: () => newspaperApi.getActive(),
    enabled: hasCharacter,
    staleTime: FIVE_MINUTES,
    refetchInterval: FIVE_MINUTES,
    refetchOnWindowFocus: true,
  });
}
