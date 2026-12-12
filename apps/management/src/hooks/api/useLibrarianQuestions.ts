import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as api from '@/lib/api/librarianQuestions';
import type { LibrarianQuestionFilters, LibrarianQuestionPage, LibrarianQuestionRow, LibrarianQuestionStats, ReviewPatch } from '@/lib/api/librarianQuestions';

const keys = {
  all: ['admin', 'librarian-questions'] as const,
  list: (filters: LibrarianQuestionFilters) => [...keys.all, 'list', filters] as const,
  stats: ['admin', 'librarian-questions', 'stats'] as const,
};

export function useLibrarianQuestions(filters: LibrarianQuestionFilters) {
  return useQuery({ queryKey: keys.list(filters), queryFn: () => api.listLibrarianQuestions(filters) });
}

/** Ricerca nel selettore delle sezioni: parte solo con almeno 2 caratteri. */
export function useLinkableSections(search: string) {
  return useQuery({
    queryKey: [...keys.all, 'sections', search],
    queryFn: () => api.searchLinkableSections(search),
    enabled: search.trim().length >= 2,
    staleTime: 60_000,
  });
}

export function useLibrarianQuestionStats() {
  return useQuery({ queryKey: keys.stats, queryFn: api.getLibrarianQuestionStats });
}

type ListSnapshot = [readonly unknown[], LibrarianQuestionPage | undefined][];

/**
 * Aggiornamento ottimistico (regola 5: nessun invalidate in onSuccess/onSettled, altrimenti
 * il refetch riporta per un attimo lo stato vecchio). Si cambia la riga in ogni elenco in cache;
 * se l'elenco è filtrato per stato e la riga non ci appartiene più, sparisce. In caso di errore si ripristina.
 */
async function applyOptimistic(
  queryClient: QueryClient,
  id: string,
  change: ReviewPatch & { remove?: boolean },
) {
  await queryClient.cancelQueries({ queryKey: keys.all });
  const lists: ListSnapshot = queryClient.getQueriesData<LibrarianQuestionPage>({ queryKey: [...keys.all, 'list'] });
  const previousStats = queryClient.getQueryData<LibrarianQuestionStats>(keys.stats);
  let before: LibrarianQuestionRow | undefined;
  for (const [, page] of lists) before ??= page?.list.find((row) => row._id === id);

  for (const [key, page] of lists) {
    if (!page) continue;
    const filters = key[3] as LibrarianQuestionFilters;
    const list: LibrarianQuestionRow[] = [];
    for (const row of page.list) {
      if (row._id !== id) { list.push(row); continue; }
      const next: LibrarianQuestionRow = {
        ...row,
        ...(change.status ? { status: change.status } : {}),
        ...(change.correctedAnswer !== undefined ? { correctedAnswer: change.correctedAnswer } : {}),
        ...(change.linkedSections !== undefined ? { linkedSections: change.linkedSections } : {}),
      };
      const leavesFilter = change.remove || (filters.status !== undefined && filters.status !== next.status);
      if (!leavesFilter) list.push(next);
    }
    const removed = page.list.length - list.length;
    queryClient.setQueryData<LibrarianQuestionPage>(key, { ...page, list, pagination: { ...page.pagination, totalItems: Math.max(0, page.pagination.totalItems - removed) } });
  }

  if (previousStats && before) {
    const status = { ...previousStats.status };
    const pendingByRoute = { ...previousStats.pendingByRoute };
    const leaving = before.status;
    const arriving = change.remove ? undefined : (change.status ?? before.status);
    if (leaving !== arriving) {
      status[leaving] = Math.max(0, status[leaving] - 1);
      if (arriving) status[arriving] += 1;
      if (leaving === 'pending') pendingByRoute[before.route] = Math.max(0, pendingByRoute[before.route] - 1);
      if (arriving === 'pending') pendingByRoute[before.route] += 1;
    }
    queryClient.setQueryData<LibrarianQuestionStats>(keys.stats, { status, pendingByRoute });
  }

  return { lists, previousStats };
}

function rollback(queryClient: QueryClient, context: Awaited<ReturnType<typeof applyOptimistic>> | undefined) {
  if (!context) return;
  for (const [key, page] of context.lists) queryClient.setQueryData(key, page);
  if (context.previousStats) queryClient.setQueryData(keys.stats, context.previousStats);
}

export function useReviewLibrarianQuestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ReviewPatch }) => api.reviewLibrarianQuestion(id, patch),
    onMutate: ({ id, patch }) => applyOptimistic(queryClient, id, patch),
    onError: (_error, _variables, context) => rollback(queryClient, context),
  });
}

export function useDeleteLibrarianQuestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteLibrarianQuestion(id),
    onMutate: (id) => applyOptimistic(queryClient, id, { remove: true }),
    onError: (_error, _variables, context) => rollback(queryClient, context),
  });
}
