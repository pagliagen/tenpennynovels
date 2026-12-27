/**
 * Hook della Posta ON. Il WebSocket (`ongame:message_delivered`) porta il messaggio completo: si
 * APPENDE alla conversazione e all'elenco senza ricaricare niente. Chi scrive fa lo stesso con la
 * risposta HTTP (il mittente non riceve l'evento). Un refetch resta solo quando nasce una
 * conversazione che la cache non conosce. Nessun invalidate dopo le scritture (regola 5).
 */

import { useEffect } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useWebSocket } from '@/contexts/WebSocketContext';
import {
  onGameMessagesApi,
  type OnGameMessage,
  type OnGameThread,
  type SendMessageRequest,
  type SendMessageResponse,
  type ThreadDetailResponse,
  type ThreadListResponse
} from '@/lib/api/onGameMessages';
import { useAuthStore } from '@/store/authStore';

export const onGameMessagesKeys = {
  all: ['onGameMessages'] as const,
  threads: () => [...onGameMessagesKeys.all, 'threads'] as const,
  thread: (threadId: string) => [...onGameMessagesKeys.threads(), threadId] as const
};

const LIST_LIMIT = 100;
const listKey = () => [...onGameMessagesKeys.threads(), 'list'] as const;
type QC = ReturnType<typeof useQueryClient>;

/** Messaggi già applicati (più componenti usano lo stesso hook: l'evento arriva a tutti) */
const applied = new Set<string>();

/**
 * Appende un messaggio alla conversazione (se è in cache) e all'elenco.
 * Ritorna false se la conversazione è nuova per la cache: serve un refetch.
 */
function applyMessage(
  qc: QC,
  message: OnGameMessage,
  patch: Partial<OnGameThread> & { _id: string }
): boolean {
  const detailKey = onGameMessagesKeys.thread(patch._id);
  qc.setQueryData<ThreadDetailResponse>(detailKey, (cur) => {
    if (!cur || cur.messages.some((m) => m._id === message._id)) return cur;
    return { ...cur, thread: { ...cur.thread, ...patch }, messages: [...cur.messages, message] };
  });

  let known = false;
  qc.setQueryData<ThreadListResponse>(listKey(), (cur) => {
    if (!cur) return cur;
    const exists = cur.threads.some((t) => t._id === patch._id);
    known = exists;
    if (exists) {
      return { ...cur, threads: cur.threads.map((t) => (t._id === patch._id ? { ...t, ...patch } : t)) };
    }
    // Conversazione nata ora: l'evento porta tutto il necessario per metterla in elenco
    if ('participants' in patch && 'category' in patch) {
      known = true;
      return { ...cur, total: cur.total + 1, threads: [patch as OnGameThread, ...cur.threads] };
    }
    return cur;
  });
  return known;
}

/** Elenco conversazioni (le più recenti) */
export function useOnGameThreads() {
  const { onMessageEvent } = useWebSocket();
  const queryClient = useQueryClient();
  const meId = useAuthStore((s) => s.selectedCharacter?._id);

  const query = useQuery({
    queryKey: [...onGameMessagesKeys.threads(), 'list'],
    queryFn: () => onGameMessagesApi.getThreads(1, LIST_LIMIT),
    staleTime: 30 * 1000
  });

  useEffect(
    () =>
      onMessageEvent((event) => {
        if (event.type !== 'ongame:message_delivered') return;
        const data = event.data as { threadId: string; messageId: string; thread?: OnGameThread; message?: OnGameMessage };
        if (applied.has(data.messageId)) return;
        applied.add(data.messageId);
        if (applied.size > 500) applied.delete(applied.values().next().value as string);

        // Payload incompleto (server vecchio): si ricarica come prima
        if (!data.thread || !data.message || !meId) {
          void queryClient.invalidateQueries({ queryKey: onGameMessagesKeys.threads() });
          return;
        }
        // Conversazione aperta in questo momento: il messaggio si legge subito, non conta come non letto
        const open = (queryClient.getQueryCache().find({ queryKey: onGameMessagesKeys.thread(data.threadId) })?.getObserversCount() ?? 0) > 0;
        const unreadCount = { ...(data.thread.unreadCount ?? {}), ...(open ? { [meId]: 0 } : {}) };
        applyMessage(queryClient, data.message, { ...data.thread, unreadCount });
        if (open) void onGameMessagesApi.markRead(data.threadId).catch(() => undefined);
      }),
    [onMessageEvent, queryClient, meId]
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

/**
 * Dopo una scrittura: il messaggio si appende subito (la risposta ha il testo, il mittente lo conosco).
 * Solo una conversazione sconosciuta alla cache (primo messaggio) ricarica elenco e conversazione.
 */
function afterSend(qc: QC, res: SendMessageResponse, me: { _id: string; name: string; surname?: string | undefined; avatar?: string | null | undefined } | null) {
  const known = !!me && !!qc.getQueryData<ThreadListResponse>(listKey())?.threads.some((t) => t._id === res.threadId);
  if (known && me) {
    const message: OnGameMessage = { ...res.message, senderId: { _id: me._id, name: me.name, ...(me.surname ? { surname: me.surname } : {}), ...(me.avatar ? { avatar: me.avatar } : {}) } };
    applyMessage(
      qc,
      message,
      {
        _id: res.threadId,
        lastMessageAt: res.message.sentAt,
        lastMessagePreview: res.message.content.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      }
    );
    return;
  }
  void qc.refetchQueries({ queryKey: listKey() });
  void qc.refetchQueries({ queryKey: onGameMessagesKeys.thread(res.threadId) });
}

/** Nuovo messaggio (posta, telefonata, consegna) o nuovo evento */
export function useSendOnGameMessage() {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.selectedCharacter);
  return useMutation({
    mutationFn: (data: SendMessageRequest) => onGameMessagesApi.sendMessage(data),
    onSuccess: (res) => afterSend(queryClient, res, me)
  });
}

/** Risposta in una conversazione esistente: il messaggio compare subito («invio…»), rollback solo su errore */
export function useReplyOnGameThread() {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.selectedCharacter);
  return useMutation({
    mutationFn: (v: { threadId: string; content: string; subject?: string }) =>
      onGameMessagesApi.reply(v.threadId, { content: v.content, ...(v.subject ? { subject: v.subject } : {}) }),
    onMutate: async (v) => {
      const key = onGameMessagesKeys.thread(v.threadId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ThreadDetailResponse>(key);
      const tmpId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      if (previous && me) {
        const temp: OnGameMessage = {
          _id: tmpId,
          onGameThreadId: v.threadId,
          category: previous.thread.category,
          senderId: { _id: me._id, name: me.name, ...(me.surname ? { surname: me.surname } : {}), ...(me.avatar ? { avatar: me.avatar } : {}) },
          ...(v.subject ? { subject: v.subject } : {}),
          content: v.content,
          sentAt: new Date().toISOString(),
          pending: true
        };
        queryClient.setQueryData<ThreadDetailResponse>(key, { ...previous, messages: [...previous.messages, temp] });
      }
      return { previous, tmpId };
    },
    onError: (_e, v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(onGameMessagesKeys.thread(v.threadId), ctx.previous);
    },
    onSuccess: (res, v, ctx) => {
      queryClient.setQueryData<ThreadDetailResponse>(onGameMessagesKeys.thread(v.threadId), (cur) =>
        cur ? { ...cur, messages: cur.messages.filter((m) => m._id !== ctx?.tmpId) } : cur
      );
      afterSend(queryClient, res, me);
    }
  });
}

/** Non letti totali (badge della TopBar) */
export function useOnGameUnreadCount() {
  const { data } = useOnGameThreads();
  const me = useAuthStore((s) => s.selectedCharacter?._id);
  const unread = me ? (data?.threads.reduce((sum, t) => sum + (t.unreadCount?.[me] ?? 0), 0) ?? 0) : 0;
  return { data: unread };
}
