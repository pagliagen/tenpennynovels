/**
 * OffGame Chat Hooks
 *
 * React Query hooks for OffGame chat operations (WhatsApp-like instant messaging).
 * Provides queries, mutations, and WebSocket integration with typing indicators.
 *
 * @module hooks/useOffGameChat
 * @since 2.0.0
 */

import { useQuery, useMutation, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useRef } from 'react';

import { useAuthStore } from '@/store/authStore';
import { useUIStore } from '@/store/uiStore';
import { useWebSocket } from '@/contexts/WebSocketContext';
import { extractCreatedOffGameChatId, offGameChatApi } from '@/lib/api/offGameChat';
import { queryKeys } from '@/lib/api/queryClient';
import type {
  ChatPreview,
  ChatDetail,
  ChatMessage,
  CreateChatPayload,
  SendMessagePayload,
  TypingIndicator,
} from '@/types/offGameChat';

/**
 * Fetch user's chats
 *
 * Fetches list of all chats (direct + groups) for the current character.
 *
 * @returns {UseQueryResult<ChatPreview[], Error>}
 */
export function useOffGameChats(): UseQueryResult<ChatPreview[], Error> {
  return useQuery({
    queryKey: queryKeys.offGameChat.chats,
    queryFn: () => offGameChatApi.getChats().then((r) => r.chats),
    staleTime: 30 * 1000, // 30 seconds
  });
}

/**
 * Fetch single chat with messages
 *
 * Fetches full message history for a specific chat.
 *
 * @param {string} chatId - Chat ID
 * @returns {UseQueryResult<ChatDetail, Error>}
 */
export function useOffGameChat(chatId: string): UseQueryResult<ChatDetail, Error> {
  return useQuery({
    queryKey: queryKeys.offGameChat.chat(chatId),
    queryFn: () => offGameChatApi.getChatMessages(chatId),
    enabled: !!chatId,
    staleTime: 15 * 1000, // 15 seconds
  });
}

/**
 * Total unread count
 *
 * Calculates sum of unread messages across all chats.
 *
 * @returns {UseQueryResult<number, Error>}
 */
export function useOffGameUnreadCount(): UseQueryResult<number, Error> {
  const { data: chats } = useOffGameChats();

  // Il totale è nella chiave: la funzione legge `chats` dalla chiusura, quindi senza questo un refetch
  // dopo l'aggiornamento della lista restituiva ancora il vecchio totale.
  const total = chats?.reduce((sum, chat) => sum + chat.unreadCount, 0) || 0;

  return useQuery({
    queryKey: [...queryKeys.offGameChat.unreadCount, total],
    queryFn: () => Promise.resolve(total),
    enabled: !!chats,
    staleTime: 1 * 60 * 1000, // 1 minute
    refetchOnWindowFocus: true,
  });
}

/**
 * Send message mutation
 *
 * Sends a message to a chat. Il messaggio restituito dal server viene aggiunto alla
 * cache del thread: il backend non manda l'evento WebSocket `offgame_message_received`
 * al mittente, quindi senza questo chi scrive non rivede il proprio messaggio finché
 * qualcos'altro non ricarica il thread. Niente invalidate sul thread (stessa logica
 * della rule 5: un refetch subito dopo rischia di sovrascrivere/sfarfallare).
 * Invalida lista chat e contatore non letti (anteprima e badge).
 *
 * @returns {UseMutationResult}
 */
export function useSendOffGameMessage() {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.selectedCharacter);

  return useMutation({
    mutationFn: ({ chatId, payload }: { chatId: string; payload: SendMessagePayload }) =>
      offGameChatApi.sendMessage(chatId, payload),
    // Update ottimistico: il messaggio compare subito come «invio…» (rollback solo su errore)
    onMutate: async ({ chatId, payload }) => {
      const key = queryKeys.offGameChat.chat(chatId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ChatDetail>(key);
      const tmpId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      if (previous && me) {
        const temp: ChatMessage = {
          _id: tmpId,
          chatId,
          senderId: me._id,
          senderName: me.name,
          ...(me.avatar ? { senderAvatar: me.avatar } : {}),
          content: payload.content,
          timestamp: new Date().toISOString(),
          actionType: 'user',
          readBy: [],
          pending: true
        };
        queryClient.setQueryData<ChatDetail>(key, { ...previous, messages: [...previous.messages, temp] });
      }
      return { previous, tmpId };
    },
    onError: (_e, { chatId }, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKeys.offGameChat.chat(chatId), ctx.previous);
    },
    onSuccess: (saved, { chatId }, ctx) => {
      queryClient.setQueryData<ChatDetail>(queryKeys.offGameChat.chat(chatId), (current) => {
        if (!current) return current;
        const withoutTemp = current.messages.filter((m) => m._id !== ctx?.tmpId);
        // Evita il doppione se lo stesso messaggio è già arrivato (refetch o evento)
        if (withoutTemp.some((m) => m._id === saved._id)) return { ...current, messages: withoutTemp };
        return { ...current, messages: [...withoutTemp, saved] };
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
      queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.unreadCount });
    },
  });
}

/**
 * Send typing indicator mutation
 *
 * Broadcasts typing status to other chat participants via WebSocket.
 *
 * @returns {UseMutationResult}
 */
export function useSendTypingIndicator() {
  return useMutation({
    mutationFn: ({ chatId, isTyping }: { chatId: string; isTyping: boolean }) =>
      offGameChatApi.sendTypingIndicator(chatId, isTyping),
  });
}

/**
 * Create chat mutation
 *
 * Creates a direct (1:1) or group chat (up to 5 participants).
 * Invalidates chat list on success.
 *
 * @returns {UseMutationResult}
 */
export function useCreateOffGameChat() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateChatPayload) => offGameChatApi.createChat(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
    },
  });
}

/**
 * Crea una chat e aspetta che la lista sia aggiornata, poi restituisce l'id.
 *
 * Il refetch PRIMA di navigare serve: la vista thread legge la chat dalla lista, e
 * aprirla prima che la lista la contenga la mostrerebbe vuota. Se la chat diretta
 * esiste già il backend restituisce quella esistente (stesso flusso).
 *
 * Usata sia dal form "Nuova chat" sia dall'apertura diretta ("scrivi a..." dai Presenti).
 * Rigetta in caso di errore: chi chiama decide come mostrarlo.
 *
 * @returns {{ createAndSync: (payload: CreateChatPayload) => Promise<string | undefined>; isPending: boolean }}
 */
export function useCreateOffGameChatAndSync() {
  const queryClient = useQueryClient();
  const createChat = useCreateOffGameChat();
  const { mutateAsync } = createChat;

  const createAndSync = useCallback(
    async (payload: CreateChatPayload): Promise<string | undefined> => {
      const response = await mutateAsync(payload);
      await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
      await queryClient.refetchQueries({ queryKey: queryKeys.offGameChat.chats });
      return extractCreatedOffGameChatId(response);
    },
    [mutateAsync, queryClient]
  );

  return { createAndSync, isPending: createChat.isPending };
}

/**
 * WebSocket integration hook
 *
 * Subscribes to WebSocket events and manages typing indicators state.
 * Invalidates queries on message received, typing, read receipts, chat updates.
 *
 * @param {string | null} selectedChatId - Currently selected chat ID
 * @returns {{ typingUsers: Map<string, Set<string>> }} Typing users by chat ID
 */
export function useOffGameChatWebSocket(selectedChatId: string | null): {
  typingUsers: Map<string, Set<string>>;
} {
  const queryClient = useQueryClient();
  const { onMessageEvent } = useWebSocket();
  const [typingUsers, setTypingUsers] = useState<Map<string, Set<string>>>(new Map());
  const typingTimeoutsRef = useRef<Map<string, NodeJS.Timeout>>(new Map());

  useEffect(() => {
    const unsubscribe = onMessageEvent((event) => {
      // Message received: invalidate chat list, selected chat, and unread count
      if (event.type === 'offgame_message_received') {
        queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
        if (selectedChatId && event.data.chatId === selectedChatId) {
          queryClient.invalidateQueries({
            queryKey: queryKeys.offGameChat.chat(selectedChatId),
          });
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.unreadCount });
      }

      // Typing indicator: update local state
      if (event.type === 'offgame_typing_indicator') {
        const { chatId, characterId, isTyping } = event.data as TypingIndicator;

        setTypingUsers((prev) => {
          const newMap = new Map(prev);
          const chatTypers = newMap.get(chatId) || new Set();

          if (isTyping) {
            chatTypers.add(characterId);
          } else {
            chatTypers.delete(characterId);
          }

          newMap.set(chatId, chatTypers);
          return newMap;
        });

        if (isTyping) {
          const timeoutKey = `${chatId}_${characterId}`;
          const existing = typingTimeoutsRef.current.get(timeoutKey);
          if (existing) clearTimeout(existing);

          const timeout = setTimeout(() => {
            setTypingUsers((prev) => {
              const newMap = new Map(prev);
              const chatTypers = newMap.get(chatId);
              if (chatTypers) {
                chatTypers.delete(characterId);
                newMap.set(chatId, chatTypers);
              }
              return newMap;
            });
            typingTimeoutsRef.current.delete(timeoutKey);
          }, 5000);
          typingTimeoutsRef.current.set(timeoutKey, timeout);
        }
      }

      // Read receipt: invalidate selected chat to update readBy array
      if (event.type === 'offgame_message_read') {
        if (selectedChatId && event.data.chatId === selectedChatId) {
          queryClient.invalidateQueries({
            queryKey: queryKeys.offGameChat.chat(selectedChatId),
          });
        }
      }

      // Chat updated (e.g., name change): invalidate chat list and selected chat
      if (event.type === 'offgame_chat_updated') {
        // Chi è stato rimosso da un gruppo lo deve sapere: il gruppo sparisce dall'elenco
        const data = event.data as { removed?: boolean; name?: string };
        if (data?.removed) {
          useUIStore.getState().addToast({ type: 'info', message: `Sei stato rimosso dal gruppo${data.name ? ` «${data.name}»` : ''}.` });
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
        if (selectedChatId && event.data.chatId === selectedChatId) {
          queryClient.invalidateQueries({
            queryKey: queryKeys.offGameChat.chat(selectedChatId),
          });
        }
      }
    });

    return unsubscribe;
  }, [selectedChatId, onMessageEvent, queryClient]);

  useEffect(() => {
    return () => {
      typingTimeoutsRef.current.forEach((timeout) => clearTimeout(timeout));
      typingTimeoutsRef.current.clear();
    };
  }, []);

  return { typingUsers };
}
