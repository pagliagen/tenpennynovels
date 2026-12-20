import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from '@/lib/api/ticketCategories';
import type { TicketCategory, TicketCategoryInput, TicketCategoryPatch } from '@/lib/api/ticketCategories';

const KEY = ['admin', 'ticket-categories'] as const;

export function useTicketCategories() {
  return useQuery({ queryKey: KEY, queryFn: api.listTicketCategories });
}

/** Cambia l'elenco in cache subito; in caso di errore lo ripristina (regola 5: niente invalidate dopo il successo). */
function useOptimistic<V>(change: (list: TicketCategory[], variables: V) => TicketCategory[]) {
  const queryClient = useQueryClient();
  return {
    onMutate: async (variables: V) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<TicketCategory[]>(KEY);
      if (previous) queryClient.setQueryData(KEY, change(previous, variables));
      return { previous };
    },
    onError: (_error: unknown, _variables: V, context?: { previous?: TicketCategory[] }) => {
      if (context?.previous) queryClient.setQueryData(KEY, context.previous);
    },
  };
}

export function useCreateTicketCategory() {
  const queryClient = useQueryClient();
  // Creazione: nessuno stato ottimistico da proteggere, qui il refetch è giusto.
  return useMutation({
    mutationFn: (input: TicketCategoryInput) => api.createTicketCategory(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateTicketCategory() {
  return useMutation({
    mutationFn: ({ value, patch }: { value: string; patch: TicketCategoryPatch }) => api.updateTicketCategory(value, patch),
    ...useOptimistic<{ value: string; patch: TicketCategoryPatch }>((list, { value, patch }) =>
      list.map((c) => (c.value === value ? { ...c, ...patch } : c))),
  });
}

export function useDeleteTicketCategory() {
  return useMutation({
    mutationFn: (value: string) => api.deleteTicketCategory(value),
    ...useOptimistic<string>((list, value) => list.filter((c) => c.value !== value)),
  });
}
