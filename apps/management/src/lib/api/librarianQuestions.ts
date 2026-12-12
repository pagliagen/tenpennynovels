/**
 * Archivio delle domande al Bibliotecario (`/admin/librarian-questions`): cosa è stato chiesto,
 * cosa ha risposto, e la valutazione (valida / non valida) di chi gestisce i documenti.
 */

import { apiClient, withRetry } from './client';
import type { ApiResponse } from '@/types/api/common';

export type QuestionStatus = 'pending' | 'valid' | 'invalid';
export type QuestionRoute = 'direct' | 'synthesis' | 'not_covered' | 'no_answer';

export interface LibrarianQuestionSource {
  heading: string;
  title: string;
  fullPath?: string;
}

/** Sezione di un documento pubblico collegata a una domanda. */
export interface LinkedSection {
  documentId: string;
  slug: string;
  title: string;
  heading: string;
  fullPath: string;
}

export interface SectionChoice extends LinkedSection {
  type: string;
}

export interface LibrarianQuestionRow {
  _id: string;
  question: string;
  /** '' = filtro «Tutti». */
  scope: string;
  route: QuestionRoute;
  topCosine: number;
  answer: string;
  aiModel?: string;
  sources: LibrarianQuestionSource[];
  askedCount: number;
  firstAskedAt: string;
  lastAskedAt: string;
  status: QuestionStatus;
  reviewedAt?: string;
  reviewedBy?: string;
  correctedAnswer?: string;
  linkedSections?: LinkedSection[];
}

export interface LibrarianQuestionFilters {
  page: number;
  status?: QuestionStatus;
  route?: QuestionRoute;
  scope?: string;
  search: string;
  sort: 'recent' | 'frequent';
}

export interface LibrarianQuestionPage {
  list: LibrarianQuestionRow[];
  pagination: { currentPage: number; totalPages: number; totalItems: number };
}

export interface LibrarianQuestionStats {
  status: Record<QuestionStatus, number>;
  pendingByRoute: Record<QuestionRoute, number>;
}

export async function listLibrarianQuestions(filters: LibrarianQuestionFilters): Promise<LibrarianQuestionPage> {
  const params = {
    page: filters.page,
    limit: 25,
    sort: filters.sort,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.route ? { route: filters.route } : {}),
    ...(filters.scope !== undefined ? { scope: filters.scope } : {}),
    ...(filters.search ? { search: filters.search } : {}),
  };
  const response = await withRetry(() => apiClient.get<LibrarianQuestionPage & { success: boolean; error?: string }>('/admin/librarian-questions', { params }));
  if (!response.data.success) throw new Error(response.data.error || 'Errore nel caricamento delle domande');
  return response.data;
}

export async function getLibrarianQuestionStats(): Promise<LibrarianQuestionStats> {
  const response = await withRetry(() => apiClient.get<ApiResponse<LibrarianQuestionStats>>('/admin/librarian-questions/stats'));
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Errore nel caricamento dei conteggi');
  return response.data.data;
}

/** Scrittura: mai ritentata da sola. */
export interface ReviewPatch {
  status?: QuestionStatus;
  correctedAnswer?: string;
  linkedSections?: LinkedSection[];
}

export async function reviewLibrarianQuestion(id: string, patch: ReviewPatch): Promise<LibrarianQuestionRow> {
  // Al server bastano documento e sezione: titolo e link li rilegge lui, e rifiuta ciò che non è pubblico.
  const body = {
    ...patch,
    ...(patch.linkedSections ? { linkedSections: patch.linkedSections.map(({ documentId, slug }) => ({ documentId, slug })) } : {}),
  };
  const response = await apiClient.patch<ApiResponse<LibrarianQuestionRow>>(`/admin/librarian-questions/${id}`, body);
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Valutazione non salvata');
  return response.data.data;
}

export async function deleteLibrarianQuestion(id: string): Promise<void> {
  const response = await apiClient.delete<ApiResponse<{ _id: string }>>(`/admin/librarian-questions/${id}`);
  if (!response.data.success) throw new Error(response.data.error || 'Eliminazione non riuscita');
}

/** Sezioni pubbliche per titolo di documento o di sezione (almeno 2 caratteri). */
export async function searchLinkableSections(search: string): Promise<SectionChoice[]> {
  const response = await withRetry(() => apiClient.get<ApiResponse<SectionChoice[]>>('/admin/librarian-questions/sections', { params: { search } }));
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Errore nella ricerca delle sezioni');
  return response.data.data;
}
