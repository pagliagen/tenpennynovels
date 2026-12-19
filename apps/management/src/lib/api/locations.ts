/**
 * Location API
 *
 * Funzioni per interagire con gli endpoint /admin/locations del backend.
 */

import { apiClient, withRetry } from './client';
import type {
  LocationDetail,
  LocationListParams,
  LocationListResponse,
  LocationHierarchyResponse,
  LocationStatsResponse,
  CreateLocationData,
  UpdateLocationData,
  MapPosition,
  LocationTagOption,
  LocationDangerOption,
  LocationDescriptivePatch
} from '@/types/api/Location';
import type { ApiResponse } from '@/types/api/common';

/**
 * Recupera lista location (flat, con paginazione)
 */
export async function getLocations(params: Partial<LocationListParams> = {}): Promise<LocationListResponse> {
  const response = await withRetry(() =>
    apiClient.get<LocationListResponse>('/admin/locations', { params })
  );
  return response.data;
}

/**
 * Recupera gerarchia location (albero)
 */
export async function getLocationHierarchy(): Promise<LocationHierarchyResponse> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<LocationHierarchyResponse>>('/admin/locations/hierarchy')
  );
  if (!response.data.success || !response.data.data) {
    throw new Error('Errore nel recupero gerarchia location');
  }
  return response.data.data;
}

/**
 * Recupera statistiche location
 */
export async function getLocationStats(): Promise<LocationStatsResponse> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<LocationStatsResponse>>('/admin/locations/stats')
  );
  if (!response.data.success || !response.data.data) {
    throw new Error('Errore nel recupero statistiche location');
  }
  return response.data.data;
}

/**
 * Registro dei tag disponibili per le location (elenco chiuso, deciso dal backend)
 */
export async function getLocationTags(): Promise<LocationTagOption[]> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<LocationTagOption[]>>('/admin/locations/tags')
  );
  if (!response.data.success || !response.data.data) {
    throw new Error('Errore nel recupero dei tag delle location');
  }
  return response.data.data;
}

/**
 * Registro dei livelli di pericolosità (elenco chiuso, deciso dal backend)
 */
export async function getLocationDangerLevels(): Promise<LocationDangerOption[]> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<LocationDangerOption[]>>('/admin/locations/danger-levels')
  );
  if (!response.data.success || !response.data.data) {
    throw new Error('Errore nel recupero dei livelli di pericolosità');
  }
  return response.data.data;
}

/**
 * Recupera dettaglio singola location
 */
export async function getLocationById(id: string): Promise<LocationDetail> {
  const response = await withRetry(() =>
    apiClient.get<ApiResponse<LocationDetail>>(`/admin/locations/${encodeURIComponent(id)}`)
  );
  if (!response.data.success || !response.data.data) {
    throw new Error('Errore nel recupero dettaglio location');
  }
  return response.data.data;
}

/**
 * Crea nuova location
 */
export async function createLocation(data: CreateLocationData): Promise<{ locationId: string; slug: string }> {
  const response = await withRetry(() =>
    apiClient.post<ApiResponse<{ locationId: string; slug: string }>>('/admin/locations', data)
  );
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Errore nella creazione location');
  }
  return response.data.data;
}

/**
 * Aggiorna location
 */
export async function updateLocation(id: string, data: UpdateLocationData): Promise<void> {
  const response = await withRetry(() =>
    apiClient.put<ApiResponse<unknown>>(`/admin/locations/${id}`, data)
  );
  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nell\'aggiornamento location');
  }
}

/**
 * Aggiorna solo pericolosità, avviso e/o curiosità (i campi non inviati restano com'erano).
 */
export async function updateLocationDescriptive(id: string, patch: LocationDescriptivePatch): Promise<void> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<unknown>>(`/admin/locations/${id}/descriptive`, patch)
  );
  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nell\'aggiornamento della location');
  }
}

/**
 * Aggiorna la posizione del marker sulla mappa (x/y percentuali 0-100).
 * Passare null per rimuovere il posizionamento (il marker sparisce dalla mappa).
 */
export async function updateLocationMapPosition(id: string, mapPosition: MapPosition | null): Promise<void> {
  const response = await withRetry(() =>
    apiClient.patch<ApiResponse<unknown>>(`/admin/locations/${id}/map-position`, { mapPosition })
  );
  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nell\'aggiornamento della posizione sulla mappa');
  }
}

/**
 * Elimina location (soft delete)
 */
export async function deleteLocation(id: string, reason: string, forceDelete = false): Promise<void> {
  const response = await withRetry(() =>
    apiClient.delete<ApiResponse<void>>(`/admin/locations/${id}`, {
      data: { reason, forceDelete }
    })
  );
  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nell\'eliminazione location');
  }
}

/**
 * Riordina location siblings
 */
export async function reorderLocations(parentId: string | null, orderedIds: string[]): Promise<void> {
  const response = await withRetry(() =>
    apiClient.put<ApiResponse<void>>('/admin/locations/reorder', { parentId, orderedIds })
  );
  if (!response.data.success) {
    throw new Error(response.data.error || 'Errore nel riordinamento location');
  }
}
