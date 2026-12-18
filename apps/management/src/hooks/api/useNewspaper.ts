import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as api from '@/lib/api/newspaper';
import type { NewspaperFilters, NewspaperInput, NewspaperItem, NewspaperPage } from '@/lib/api/newspaper';

const keys = {
  all: ['admin', 'newspaper'] as const,
  list: (filters: NewspaperFilters) => [...keys.all, 'list', filters] as const,
};

export function useNewspaper(filters: NewspaperFilters) {
  return useQuery({ queryKey: keys.list(filters), queryFn: () => api.listNewspaper(filters) });
}

type ListSnapshot = [readonly unknown[], NewspaperPage | undefined][];

/**
 * Modifica/eliminazione ottimistiche (regola 5: niente invalidate in onSuccess/onSettled, il refetch
 * riporterebbe per un attimo lo stato vecchio). La riga cambia in ogni elenco in cache; se l'elenco è
 * filtrato per stato e la riga non ci appartiene più, sparisce. In caso di errore si ripristina.
 */
async function applyOptimistic(queryClient: QueryClient, id: string, next: NewspaperItem | null) {
  await queryClient.cancelQueries({ queryKey: keys.all });
  const lists: ListSnapshot = queryClient.getQueriesData<NewspaperPage>({ queryKey: [...keys.all, 'list'] });
  for (const [key, page] of lists) {
    if (!page) continue;
    const filters = key[3] as NewspaperFilters;
    const list: NewspaperItem[] = [];
    for (const row of page.list) {
      if (row._id !== id) { list.push(row); continue; }
      if (next && (!filters.status || filters.status === next.status)) list.push(next);
    }
    const removed = page.list.length - list.length;
    queryClient.setQueryData<NewspaperPage>(key, { ...page, list, pagination: { ...page.pagination, totalItems: Math.max(0, page.pagination.totalItems - removed) } });
  }
  return { lists };
}

function rollback(queryClient: QueryClient, context: Awaited<ReturnType<typeof applyOptimistic>> | undefined) {
  if (!context) return;
  for (const [key, page] of context.lists) queryClient.setQueryData(key, page);
}

export function useCreateNewspaperItem() {
  const queryClient = useQueryClient();
  // Una creazione non ha uno stato ottimistico da proteggere: qui il refetch è giusto (la regola 5 vale per i toggle).
  return useMutation({
    mutationFn: (input: NewspaperInput) => api.createNewspaperItem(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateNewspaperItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<NewspaperInput> }) => api.updateNewspaperItem(id, patch),
    onMutate: async ({ id, patch }) => {
      const current = queryClient.getQueriesData<NewspaperPage>({ queryKey: [...keys.all, 'list'] })
        .flatMap(([, page]) => page?.list ?? []).find((row) => row._id === id);
      if (!current) return undefined;
      const merged = { ...current, ...patch };
      return applyOptimistic(queryClient, id, { ...merged, status: api.statusOf(merged) });
    },
    onError: (_error, _variables, context) => rollback(queryClient, context),
  });
}

export function useDeleteNewspaperItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteNewspaperItem(id),
    onMutate: (id) => applyOptimistic(queryClient, id, null),
    onError: (_error, _variables, context) => rollback(queryClient, context),
  });
}
