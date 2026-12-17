/**
 * Hook della Posta ON. Il WebSocket (`ongame:message_delivered`, emesso dal backend ai
 * destinatari) ricarica elenco e conversazione aperta; nessun invalidate dopo le scritture
 * (regola 5): l'elenco si aggiorna con `refetchQueries` solo quando nasce o cambia un thread.
 */

import { useEffect } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useWebSocket } from '@/contexts/WebSocketContext';
import {
  onGameMessagesApi,
  type SendMessageRequest,
  type SendMessageResponse
} from '@/lib/api/onGameMessages';
import { useAuthStore } from '@/store/authStore';

export const onGameMessagesKeys = {
  all: ['onGameMessages'] as const,
  threads: () => [...onGameMessagesKeys.all, 'threads'] as const,
  thread: (threadId: string) => [...onGameMessagesKeys.threads(), threadId] as const
};

const LIST_LIMIT = 100;

/** Elenco conversazioni (le più recenti) */
export function useOnGameThreads() {
  const { onMessageEvent } = useWebSocket();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [...onGameMessagesKeys.threads(), 'list'],
    queryFn: () => onGameMessagesApi.getThreads(1, LIST_LIMIT),
    staleTime: 30 * 1000
  });

  useEffect(
    () =>
      onMessageEvent((event) => {
        if (event.type === 'ongame:message_delivered') {
          void queryClient.invalidateQueries({ queryKey: onGameMessagesKeys.threads() });
        }
      }),
    [onMessageEvent, queryClient]
  );

  return query;
}

/** Conversazione con i messaggi (aprirla azzera i non letti: si riallinea anche l'elenco) */
export function useOnGameThread(threadId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: onGameMessagesKeys.thread(threadId ?? ''),
    queryFn: () => onGameMessagesApi.getThread(threadId as string),
    enabled: !!threadId,
    staleTime: 10 * 1000
  });
  const loaded = !!query.data;
  useEffect(() => {
    if (loaded) void queryClient.invalidateQueries({ queryKey: [...onGameMessagesKeys.threads(), 'list'] });
  }, [loaded, threadId, queryClient]);
  return query;
}

function refreshAfterSend(queryClient: ReturnType<typeof useQueryClient>, res: SendMessageResponse) {
  void queryClient.refetchQueries({ queryKey: [...onGameMessagesKeys.threads(), 'list'] });
  void queryClient.refetchQueries({ queryKey: onGameMessagesKeys.thread(res.threadId) });
}

/** Nuovo messaggio (posta, telefonata, consegna) o nuovo evento */
export function useSendOnGameMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: SendMessageRequest) => onGameMessagesApi.sendMessage(data),
    onSuccess: (res) => refreshAfterSend(queryClient, res)
  });
}

/** Risposta in una conversazione esistente */
export function useReplyOnGameThread() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { threadId: string; content: string; subject?: string }) =>
      onGameMessagesApi.reply(v.threadId, { content: v.content, ...(v.subject ? { subject: v.subject } : {}) }),
    onSuccess: (res) => refreshAfterSend(queryClient, res)
  });
}

/** Non letti totali (badge della TopBar) */
export function useOnGameUnreadCount() {
  const { data } = useOnGameThreads();
  const me = useAuthStore((s) => s.selectedCharacter?._id);
  const unread = me ? (data?.threads.reduce((sum, t) => sum + (t.unreadCount?.[me] ?? 0), 0) ?? 0) : 0;
  return { data: unread };
}
