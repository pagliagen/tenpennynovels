/**
 * OffGame Chat API Service
 *
 * API client for OffGame chat operations (WhatsApp-like instant messaging).
 * Handles chat list, messages, creation, typing indicators, read receipts.
 *
 * @module lib/api/offGameChat
 * @since 2.0.0
 */

import type {
  ChatMessage,
  ChatPreview,
  ChatDetail,
  CreateChatPayload,
  SendMessagePayload,
} from '@/types/offGameChat';

import { api, apiClient } from './client';
import { toChatMessage, type OffGameMessageDoc } from './offGameChatMapper';
import { logger } from '@common/logger';

/** Payload lista chat (corpo HTTP dopo un livello di unwrap dal client). */
interface OffGameChatsListBody {
  list: ChatPreview[];
}

interface OffGameMessagesBody {
  data?: {
    messages?: OffGameMessageDoc[];
  };
}

/** Supporta risposte `{ data: { _id } }` e `{ data: { data: { _id } } }` dal gateway. */
export function extractCreatedOffGameChatId(payload: unknown): string | undefined {
  if (payload === null || typeof payload !== 'object') return undefined;
  const root = payload as { data?: unknown };
  const layer1 = root.data;
  if (!layer1 || typeof layer1 !== 'object') return undefined;
  const o1 = layer1 as { _id?: unknown; data?: unknown };
  if (typeof o1._id === 'string') return o1._id;
  const layer2 = o1.data;
  if (layer2 && typeof layer2 === 'object' && typeof (layer2 as { _id?: unknown })._id === 'string') {
    return (layer2 as { _id: string })._id;
  }
  return undefined;
}

export const offGameChatApi = {
  /**
   * Get user's chats
   *
   * Fetches list of all chats (direct + groups) for the current character.
   * Includes last message, unread count, mute status.
   *
   * @returns {Promise<{ chats: ChatPreview[] }>}
   */
  async getChats(): Promise<{ chats: ChatPreview[] }> {
    const body = await api.get<OffGameChatsListBody>('/game/offgame-chats');
    return { chats: body.list };
  },

  /**
   * Get chat messages
   *
   * Fetches full message history for a specific chat.
   * Also fetches chat metadata from chats list.
   *
   * @param {string} chatId - Chat ID
   * @returns {Promise<ChatDetail>} Chat with messages
   */
  async getChatMessages(chatId: string): Promise<ChatDetail> {
    const body = await api.get<OffGameMessagesBody>(`/game/offgame-chats/${chatId}/messages`);
    const messages = (body.data?.messages ?? []).map(toChatMessage);

    // Fetch chat metadata from chats list
    const chatsResponse = await this.getChats();
    let chat = chatsResponse.chats.find((c) => c._id === chatId);

    // If chat not found in list (race condition after create), create placeholder
    if (!chat) {
      logger.warn(`[OffGameChat] Chat ${chatId} not found in list, using placeholder`);
      chat = {
        _id: chatId,
        type: 'direct',
        participants: [],
        unreadCount: 0,
        isMuted: false,
        lastActivity: new Date().toISOString(),
      };
    }

    return { chat, messages };
  },

  /**
   * Create new chat
   *
   * Creates a direct (1:1) or group chat (up to 5 participants).
   *
   * @param {CreateChatPayload} payload - Chat creation data
   * @returns {Promise<any>} Created chat
   */
  async createChat(payload: CreateChatPayload) {
    return api.post('/game/offgame-chats', payload);
  },

  /**
   * Send message
   *
   * Sends a message to a chat. Triggers WebSocket broadcast to all participants.
   *
   * @param {string} chatId - Chat ID
   * @param {SendMessagePayload} payload - Message data
   * @returns {Promise<any>} Sent message
   */
  async sendMessage(chatId: string, payload: SendMessagePayload): Promise<ChatMessage> {
    const body = await api.post<{ data: OffGameMessageDoc }>(
      `/game/offgame-chats/${chatId}/messages`,
      payload
    );
    return toChatMessage(body.data);
  },

  /**
   * Send typing indicator
   *
   * Broadcasts typing status to other chat participants via WebSocket.
   *
   * @param {string} chatId - Chat ID
   * @param {boolean} isTyping - True if typing, false if stopped
   * @returns {Promise<any>}
   */
  async sendTypingIndicator(chatId: string, isTyping: boolean) {
    return api.post(`/game/offgame-chats/${chatId}/typing`, { isTyping });
  },

  /**
   * Update chat name
   *
   * Renames a group chat (admin only). Triggers WebSocket broadcast.
   *
   * @param {string} chatId - Chat ID
   * @param {string} name - New group name
   * @returns {Promise<any>}
   */
  async updateChatName(chatId: string, name: string) {
    return api.patch(`/game/offgame-chats/${chatId}/name`, { name });
  },

  /**
   * Leave chat
   *
   * Removes current character from chat participants.
   *
   * @param {string} chatId - Chat ID
   * @returns {Promise<any>}
   */
  async leaveChat(chatId: string) {
    return api.post(`/game/offgame-chats/${chatId}/leave`);
  },

  /** «Segna tutto come letto» */
  async markAllRead() {
    return api.post('/game/offgame-chats/read-all');
  },

  /** Ids delle chat con un messaggio che contiene il testo */
  async searchChatIds(q: string): Promise<string[]> {
    const response = await apiClient.get<{ data: { chatIds: string[] } }>('/game/offgame-chats/search', { params: { q } });
    return response.data.data.chatIds;
  },

  /** Un admin del gruppo toglie un partecipante */
  async removeMember(chatId: string, characterId: string) {
    return api.delete(`/game/offgame-chats/${chatId}/members/${characterId}`);
  },

  /** Foto del gruppo (solo admin): file nel campo `file` */
  async updateChatAvatar(chatId: string, file: File): Promise<string> {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.patch<{ data: { url: string } }>(`/game/offgame-chats/${chatId}/avatar`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data.data.url;
  },
};
