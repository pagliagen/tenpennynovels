/**
 * Scene di gioco (`/admin/chat-scenes`): le giocate chiuse e la loro divisione.
 */

import { apiClient, withRetry } from './client';
import type { ApiResponse } from '@/types/api/common';

export interface ChatSceneRow {
  _id: string;
  locationName: string;
  startedAt: string;
  closedAt: string;
  messageCount: number;
  participants: string[];
  hasSummary: boolean;
}

export interface ChatSceneMessage {
  _id: string;
  characterName: string;
  content: string;
  timestamp: string;
  position: string | null;
}

export interface ChatSceneDetail {
  _id: string;
  locationName: string;
  status: 'open' | 'closed';
  startedAt: string;
  summaryTitle: string | null;
  summaryText: string | null;
  messages: ChatSceneMessage[];
}

export interface ChatScenePage {
  list: ChatSceneRow[];
  pagination: { currentPage: number; totalPages: number; totalItems: number };
}

export async function listChatScenes(page: number, search: string): Promise<ChatScenePage> {
  const response = await withRetry(() => apiClient.get<ChatScenePage & { success: boolean; error?: string }>('/admin/chat-scenes', { params: { page, limit: 25, ...(search ? { search } : {}) } }));
  if (!response.data.success) throw new Error(response.data.error || 'Errore nel caricamento delle scene');
  return response.data;
}

export async function getChatScene(sceneId: string): Promise<ChatSceneDetail> {
  const response = await withRetry(() => apiClient.get<ApiResponse<ChatSceneDetail>>(`/admin/chat-scenes/${sceneId}`));
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Errore nel caricamento della scena');
  return response.data.data;
}

/** Scrittura: mai ritentata da sola. */
export async function splitChatScene(sceneId: string, messageIds: string[]): Promise<{ newSceneId: string; moved: number }> {
  const response = await apiClient.post<ApiResponse<{ newSceneId: string; moved: number }>>(`/admin/chat-scenes/${sceneId}/split`, { messageIds });
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Divisione non riuscita');
  return response.data.data;
}
