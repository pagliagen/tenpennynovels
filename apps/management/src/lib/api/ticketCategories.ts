/**
 * Categorie dei ticket (`/admin/tickets/categories`). Stanno nel database: il giocatore sceglie fra
 * le attive, e reparto e priorità del ticket nascono da qui.
 */

import { apiClient, withRetry } from './client';
import type { ApiResponse } from '@/types/api/common';

export const CATEGORY_DEPARTMENTS = [
  { value: 'master', label: 'Master' },
  { value: 'technical', label: 'Tecnico' },
  { value: 'moderation', label: 'Moderazione' },
  { value: 'administration', label: 'Amministrazione' },
  { value: 'general', label: 'Generale' },
] as const;

/** Ordine con cui si mostrano i reparti (amministrazione per prima: sono le richieste più frequenti). */
export const DEPARTMENT_ORDER = ['administration', 'master', 'moderation', 'technical', 'general'] as const;

/** Categorie raggruppate per reparto, nell'ordine di `DEPARTMENT_ORDER`; i reparti vuoti non compaiono. */
export function groupByDepartment<T extends { department: string; label: string }>(list: readonly T[]): { department: string; items: T[] }[] {
  const known: readonly string[] = DEPARTMENT_ORDER;
  const departments = [...DEPARTMENT_ORDER, ...[...new Set(list.map((c) => c.department))].filter((d) => !known.includes(d))];
  return departments
    .map((department) => ({ department, items: list.filter((c) => c.department === department).sort((a, b) => a.label.localeCompare(b.label, 'it')) }))
    .filter((g) => g.items.length > 0);
}

export const CATEGORY_PRIORITIES = [
  { value: 'low', label: 'Bassa' },
  { value: 'medium', label: 'Media' },
  { value: 'high', label: 'Alta' },
  { value: 'critical', label: 'Critica' },
] as const;

export interface TicketCategory {
  value: string;
  label: string;
  description: string;
  descriptionHtml: string;
  department: string;
  defaultPriority: string;
  active: boolean;
  autoClose: boolean;
  autoCloseMessage: string | null;
  autoCloseDelaySeconds: number;
  ticketCount: number;
}

export type TicketCategoryInput = Omit<TicketCategory, 'ticketCount'>;
export type TicketCategoryPatch = Partial<Omit<TicketCategoryInput, 'value'>>;

export async function listTicketCategories(): Promise<TicketCategory[]> {
  const response = await withRetry(() => apiClient.get<ApiResponse<{ categories: TicketCategory[] }>>('/admin/tickets/categories'));
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Errore nel caricamento delle categorie');
  return response.data.data.categories;
}

/** Scritture: mai ritentate da sole. */
export async function createTicketCategory(input: TicketCategoryInput): Promise<void> {
  const response = await apiClient.post<ApiResponse<unknown>>('/admin/tickets/categories', input);
  if (!response.data.success) throw new Error(response.data.error || 'Categoria non creata');
}

export async function updateTicketCategory(value: string, patch: TicketCategoryPatch): Promise<void> {
  const response = await apiClient.patch<ApiResponse<unknown>>(`/admin/tickets/categories/${value}`, patch);
  if (!response.data.success) throw new Error(response.data.error || 'Categoria non salvata');
}

export async function deleteTicketCategory(value: string): Promise<void> {
  const response = await apiClient.delete<ApiResponse<undefined>>(`/admin/tickets/categories/${value}`);
  if (!response.data.success) throw new Error(response.data.error || 'Eliminazione non riuscita');
}
