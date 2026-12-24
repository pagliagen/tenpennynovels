/**
 * Analisi AI dei personaggi in attesa — `/admin/character-review`. Disponibile solo se
 * `featureFlagsStore.characterReviewAiEnabled` (ENABLE_IA_CHARACTER_REVIEW + modello disponibile).
 */
import { apiClient } from './client';
import type { AiReview } from '@/types/api/CharacterAiReview';
import type { ApiResponse } from '@/types/api/common';

/** Una chiamata al modello dura pochi secondi: timeout lungo e MAI retry (costa credito e raddoppierebbe il lavoro). */
const AI_TIMEOUT_MS = 60_000;

export async function getStoredAiReview(characterId: string): Promise<AiReview | null> {
  const response = await apiClient.get<ApiResponse<{ review: AiReview | null }>>(`/admin/character-review/${characterId}`);
  if (!response.data.success) throw new Error(response.data.error || 'Errore nella lettura dell\'analisi');
  return response.data.data?.review ?? null;
}

export async function runAiReview(characterId: string): Promise<AiReview> {
  const response = await apiClient.post<ApiResponse<{ review: AiReview }>>(`/admin/character-review/${characterId}`, undefined, { timeout: AI_TIMEOUT_MS });
  if (!response.data.success || !response.data.data) throw new Error(response.data.error || 'Il servizio AI non ha risposto');
  return response.data.data.review;
}
