/**
 * Giornale (`/admin/newspaper`): notizie di testo con inizio e fine (date REALI), mostrate nella
 * sidebar del gioco. Senza fine la notizia resta finché non la si toglie.
 */

import { apiClient, withRetry } from './client';
import type { ApiResponse } from '@/types/api/common';

export type NewspaperStatus = 'scheduled' | 'active' | 'expired';

export const NEWSPAPER_TEXT_MAX = 500;

export interface NewspaperItem {
  _id: string;
  text: string;
  startsAt: string;
  endsAt: string | null;
  status: NewspaperStatus;
  createdBy: string | null;
  lastModifiedBy: string | null;
}

export interface NewspaperFilters {
  page: number;
  status?: NewspaperStatus;
}

export interface NewspaperPage {
  list: NewspaperItem[];
  pagination: { currentPage: number; totalPages: number; totalItems: number };
}

export interface NewspaperInput {
  text: string;
  startsAt: string;
  endsAt: string | null;
}

/** Lo stesso criterio del backend (`utils/newspaperWindow.ts`): inizio incluso, fine esclusa. */
export function statusOf(item: { startsAt: string; endsAt: string | null }, now: Date = new Date()): NewspaperStatus {
  if (new Date(item.startsAt).getTime() > now.getTime()) return 'scheduled';
  if (item.endsAt && new Date(item.endsAt).getTime() <= now.getTime()) return 'expired';
  return 'active';
}

export async function listNewspaper(filters: NewspaperFilters): Promise<NewspaperPage> {
  const params = { page: filters.page, limit: 25, ...(filters.status ? { status: filters.status } : {}) };
  const response = await withRetry(() => apiClient.get<NewspaperPage & { success: boolean; error?: string }>('/admin/newspaper', { params }));
  if (!response.data.success) throw new Error(response.data.error || 'Errore nel caricamento delle notizie');
  return response.data;
}

/** Scritture: mai ritentate da sole. */
export async function createNewspaperItem(input: NewspaperInput): Promise<NewspaperItem> {
  const response = await apiClient.post<ApiResponse<NewspaperItem>>('/admin/newspaper', input);
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Notizia non creata');
  return response.data.data;
}

export async function updateNewspaperItem(id: string, patch: Partial<NewspaperInput>): Promise<NewspaperItem> {
  const response = await apiClient.patch<ApiResponse<NewspaperItem>>(`/admin/newspaper/${id}`, patch);
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Notizia non salvata');
  return response.data.data;
}

export async function deleteNewspaperItem(id: string): Promise<void> {
  const response = await apiClient.delete<ApiResponse<undefined>>(`/admin/newspaper/${id}`);
  if (!response.data.success) throw new Error(response.data.error || 'Eliminazione non riuscita');
}
