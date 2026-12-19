/**
 * Editorial AI API
 *
 * Endpoint /admin/editorial del backend. La revisione di canone è deterministica ed è sempre attiva;
 * le funzioni con il modello dipendono da featureFlagsStore.editorialAiEnabled.
 */

import { apiClient, withRetry } from './client';
import type { CanonReport, SeoGeneration } from '@/types/api/Editorial';
import type { ApiResponse } from '@/types/api/common';

export async function getCanonCheck(): Promise<CanonReport> {
  const response = await withRetry(() => apiClient.get<ApiResponse<CanonReport>>('/admin/editorial/canon-check'));
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nella revisione di canone');
  }
  return response.data.data;
}

/** Una generazione dura da pochi secondi a un minuto: timeout lungo e MAI retry (raddoppierebbe il lavoro del modello). */
const AI_TIMEOUT_MS = 130_000;

/**
 * Genera la descrizione SEO di un documento e la SALVA (a differenza dei suggerimenti per le location).
 * Il backend accetta solo una bozza che supera tutti i controlli: altrimenti risponde 422 e non salva nulla.
 */
export async function generateSeoDescription(documentId: string): Promise<SeoGeneration> {
  const response = await apiClient.post<ApiResponse<SeoGeneration>>(`/admin/editorial/ai/documents/${documentId}/generate-seo`, undefined, { timeout: AI_TIMEOUT_MS });
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Il servizio AI non ha risposto');
  }
  return response.data.data;
}
