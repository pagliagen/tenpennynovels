/**
 * Document API
 *
 * Funzioni per interagire con gli endpoint /admin/documents del backend.
 */

import { apiClient, withRetry } from './client';
import type {
  Document,
  DocumentListParams,
  DocumentTreeResponse,
  CreateDocumentData,
  UpdateDocumentData,
  DocumentSubtype,
  SeoDocument
} from '@/types/api/Document';
import type { ApiResponse } from '@/types/api/common';

/**
 * Recupera albero documenti raggruppati per subtype
 * Endpoint: GET /admin/documents?type=ambientazione|regolamento
 */
export async function getDocuments(params: Partial<DocumentListParams>): Promise<DocumentTreeResponse> {
  const response = await withRetry(() =>
    apiClient.get<DocumentTreeResponse>('/admin/documents', { params })
  );
  return response.data;
}

/**
 * Recupera singolo document per ID
 */
export async function getDocumentById(id: string): Promise<Document> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<Document>>(`/admin/documents/${encodeURIComponent(id)}`)
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nel recupero documento');
  }

  return response.data.data;
}

/**
 * Fetch document with all children recursively
 */
export async function getDocumentWithChildren(id: string): Promise<{
  document: Document;
  children: Document[];
  childCount: number;
  exceededLimit: boolean;
}> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<any>>(`/admin/documents/${encodeURIComponent(id)}/with-children?depth=10`)
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Error fetching document hierarchy');
  }

  return response.data.data;
}

/**
 * Crea nuovo document
 */
export async function createDocument(data: CreateDocumentData): Promise<Document> {
  const response = await withRetry(() =>
    apiClient.post<ApiResponse<Document>>('/admin/documents', data)
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nella creazione documento');
  }

  return response.data.data;
}

/**
 * Aggiorna document
 */
export async function updateDocument(id: string, data: UpdateDocumentData): Promise<Document> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<Document>>(`/admin/documents/${encodeURIComponent(id)}`, data)
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nell\'aggiornamento documento');
  }

  return response.data.data;
}

/**
 * Autosave leggero (debounce editor): niente re-embed/SEO, a differenza di updateDocument.
 */
export async function autosaveDocument(id: string, data: { title?: string; contentDelta?: any }): Promise<{ lastUpdated: string }> {
  const response = await apiClient.patch<ApiResponse<{ lastUpdated: string }>>(`/admin/documents/${encodeURIComponent(id)}/autosave`, data);

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nell\'autosave documento');
  }

  return response.data.data;
}

/**
 * Token firmato short-lived per l'iframe di preview live in apps/documents
 */
export async function getDocumentPreviewToken(id: string): Promise<{ token: string; expiresAt: string }> {
  const response = await apiClient.get<ApiResponse<{ token: string; expiresAt: string }>>(`/admin/documents/${encodeURIComponent(id)}/preview-token`);

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nella generazione del token preview');
  }

  return response.data.data;
}

/**
 * Elimina document (soft delete)
 */
export async function deleteDocument(id: string): Promise<void> {
  const response = await withRetry(() =>
    apiClient.delete<ApiResponse<void>>(`/admin/documents/${encodeURIComponent(id)}`)
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nell\'eliminazione documento');
  }
}

/**
 * Reorder siblings
 */
export async function reorderSiblings(parentId: string | null, orderedIds: string[]): Promise<void> {
  const response = await withRetry(() =>
    apiClient.put<ApiResponse<void>>(`/admin/documents/reorder`, { parentId, orderedIds })
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel riordinamento siblings');
  }
}

/**
 * Sposta un documento: nuovo genitore (null = primo livello) e posizione fra i
 * fratelli (`beforeId`; null = in coda). Il server valida cicli, sottotipo e
 * profondità. Niente retry: una violazione non si risolve riprovando.
 */
export async function moveDocument(
  documentId: string,
  parentId: string | null,
  beforeId: string | null
): Promise<void> {
  const response = await apiClient.patch<ApiResponse<void>>(`/admin/documents/${documentId}/move`, {
    parentId,
    beforeId
  });

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nello spostamento del documento');
  }
}

/**
 * Reorder single document (update order and optionally parentId)
 */
export async function reorderDocument(documentId: string, order: number, parentId: string): Promise<void> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<void>>(`/admin/documents/${documentId}`, { order, parentId })
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel riordinamento documento');
  }
}

/**
 * Toggle document visibility
 */
export async function toggleDocumentVisibility(id: string): Promise<void> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<void>>(`/admin/documents/${encodeURIComponent(id)}/toggle-visibility`)
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel toggle visibilità documento');
  }
}

/**
 * Toggle document draft status
 */
export async function toggleDocumentDraft(id: string): Promise<void> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<void>>(`/admin/documents/${encodeURIComponent(id)}/toggle-draft`)
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel toggle draft documento');
  }
}

/**
 * Toggle document public/private status
 */
export async function toggleDocumentPublic(id: string): Promise<void> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<void>>(`/admin/documents/${encodeURIComponent(id)}/toggle-public`)
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel toggle pubblico documento');
  }
}

// ========== SUBTYPES API ==========

/**
 * Get subtypes (filterable by type)
 */
export async function getSubtypes(type?: string): Promise<DocumentSubtype[]> {
  const params = type ? { type } : {};
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<DocumentSubtype[]>>('/admin/subtypes', { params })
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel recupero subtypes');
  }

  return response.data.data || [];
}

/**
 * Create subtype
 */
export async function createSubtype(data: { slug: string; title: string; type: string }): Promise<DocumentSubtype> {
  const response = await withRetry(() =>
    apiClient.post<ApiResponse<DocumentSubtype>>('/admin/subtypes', data)
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nella creazione subtype');
  }

  return response.data.data;
}

/**
 * Update subtype
 */
export async function updateSubtype(id: string, data: { slug?: string; title?: string; expandedByDefault?: boolean }): Promise<DocumentSubtype> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<DocumentSubtype>>(`/admin/subtypes/${id}`, data)
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nell\'aggiornamento subtype');
  }

  return response.data.data;
}

/**
 * Delete subtype
 */
export async function deleteSubtype(id: string): Promise<void> {
  const response = await withRetry(() =>
    apiClient.delete<ApiResponse<void>>(`/admin/subtypes/${id}`)
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nell\'eliminazione subtype');
  }
}

/**
 * Reorder subtypes
 */
export async function reorderSubtypes(type: string, orderedIds: string[]): Promise<void> {
  const response = await withRetry(() =>
    apiClient.put<ApiResponse<void>>('/admin/subtypes/reorder', { type, orderedIds })
  );

  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel riordinamento subtypes');
  }
}

// ========== SEO API ==========

/**
 * Get all documents with SEO fields
 */
export async function getSeoDocuments(): Promise<{ documents: SeoDocument[] }> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<{ documents: SeoDocument[] }>>('/admin/documents/seo')
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nel recupero documenti SEO');
  }

  return response.data.data;
}

/**
 * Modifica a mano della descrizione SEO. Endpoint dedicato: `PATCH /:id` non la accetta e farebbe il re-embed del documento.
 */
export async function updateSeoDescription(id: string, description: string): Promise<{ _id: string; description: string; previous: string }> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<{ _id: string; description: string; previous: string }>>(`/admin/documents/${encodeURIComponent(id)}/seo-description`, { description })
  );

  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nel salvataggio della descrizione SEO');
  }

  return response.data.data;
}
