import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminTicketDetailApi, type TicketPriority } from '@/lib/api/adminTicketDetail';
import { adminTicketsQueryKeys } from './useAdminTicketsList';

export const ticketDetailKey = (id: string) => [...adminTicketsQueryKeys.all, 'detail', id] as const;

export function useAdminTicketDetail(id: string | null) {
  return useQuery({
    queryKey: ticketDetailKey(id ?? ''),
    queryFn: () => adminTicketDetailApi.get(id as string),
    enabled: !!id,
  });
}

/** Le azioni cambiano stato/assegnatario/priorità anche nella lista: si rileggono entrambi (non sono toggle ottimistici). */
export function useAdminTicketActions(id: string) {
  const queryClient = useQueryClient();
  const refresh = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: adminTicketsQueryKeys.all });
  };
  return {
    sendMessage: useMutation({
      mutationFn: (v: { content: string; isInternal: boolean }) => adminTicketDetailApi.sendMessage(id, v.content, v.isInternal),
      onSuccess: refresh,
    }),
    take: useMutation({ mutationFn: () => adminTicketDetailApi.take(id), onSuccess: refresh }),
    release: useMutation({ mutationFn: () => adminTicketDetailApi.release(id), onSuccess: refresh }),
    setPriority: useMutation({
      mutationFn: (v: { priority: TicketPriority; reason?: string }) => adminTicketDetailApi.setPriority(id, v.priority, v.reason),
      onSuccess: refresh,
    }),
    saveNote: useMutation({ mutationFn: (note: string) => adminTicketDetailApi.saveNote(id, note), onSuccess: refresh }),
    close: useMutation({ mutationFn: (resolution: string) => adminTicketDetailApi.close(id, resolution), onSuccess: refresh }),
  };
}
