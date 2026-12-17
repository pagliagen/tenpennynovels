/**
 * Posta ON (in-character): 4 tipologie, nessun costo né ritardo.
 * Backend: `modules/game/controllers/OnGameMessageController.ts`.
 */

import { apiClient } from './client';

export type OnGameCategory = 'posta' | 'telefonata' | 'evento' | 'oggetto';

export interface PopulatedCharacter {
  _id: string;
  name: string;
  surname?: string;
  avatar?: string;
}

export interface OnGameThread {
  _id: string;
  category: OnGameCategory;
  participants: PopulatedCharacter[];
  /** Solo eventi */
  title?: string;
  createdBy?: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  unreadCount: Record<string, number>;
}

export interface OnGameMessage {
  _id: string;
  onGameThreadId: string;
  category: OnGameCategory;
  senderId: PopulatedCharacter | string;
  subject?: string;
  content: string;
  sentAt: string;
  /** Presente nelle consegne scritte dal sistema dopo un passaggio oggetto */
  source?: { kind: 'transfer'; refId: string };
}

export interface SendMessageRequest {
  category: OnGameCategory;
  /** Posta/Telefonata/Consegna: uno solo. Evento: i partecipanti (l'autore è aggiunto dal server) */
  recipientIds: string[];
  subject?: string;
  /** Solo eventi */
  title?: string;
  content: string;
}

export interface SendMessageResponse {
  threadId: string;
  message: OnGameMessage;
}

export interface ThreadListResponse {
  threads: OnGameThread[];
  total: number;
  page: number;
  totalPages: number;
}

export interface ThreadDetailResponse {
  thread: OnGameThread;
  messages: OnGameMessage[];
}

export const onGameMessagesApi = {
  /** POST /game/messages */
  async sendMessage(data: SendMessageRequest): Promise<SendMessageResponse> {
    const response = await apiClient.post<{ data: SendMessageResponse }>('/game/messages', data);
    return response.data.data;
  },

  /** POST /game/ongame-threads/:id/messages — risposta in una conversazione (obbligatoria per gli eventi) */
  async reply(threadId: string, data: { content: string; subject?: string }): Promise<SendMessageResponse> {
    const response = await apiClient.post<{ data: SendMessageResponse }>(`/game/ongame-threads/${threadId}/messages`, data);
    return response.data.data;
  },

  /** GET /game/ongame-threads */
  async getThreads(page = 1, limit = 25): Promise<ThreadListResponse> {
    const response = await apiClient.get<{ data: ThreadListResponse }>('/game/ongame-threads', { params: { page, limit } });
    return response.data.data;
  },

  /** GET /game/ongame-threads/:id (azzera i non letti) */
  async getThread(threadId: string): Promise<ThreadDetailResponse> {
    const response = await apiClient.get<{ data: ThreadDetailResponse }>(`/game/ongame-threads/${threadId}`);
    return response.data.data;
  },

  /** DELETE /game/messages/:id — solo il mittente, entro 5 minuti */
  async deleteMessage(messageId: string): Promise<void> {
    await apiClient.delete(`/game/messages/${messageId}`);
  },
};
