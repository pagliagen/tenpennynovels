/**
 * Character Diary Hooks
 *
 * Diario classico, personaggi incontrati, e sessioni di gioco ("role") del personaggio.
 *
 * @module hooks/useCharacterDiary
 */

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

/**
 * `api.get/post/...` spogliano solo l'involucro di trasporto axios, restituendo
 * il body JSON del backend così com'è. I controller di questo modulo usano
 * `successResponse(payload)` → `{ success, data: payload, timestamp }`: va
 * quindi letto `.data`, non il payload direttamente (a differenza di
 * `listResponse`, che mette i campi al livello radice — vedi useTickets.ts).
 */
async function unwrap<T>(promise: Promise<{ data: T }>): Promise<T> {
  const result = await promise;
  return result.data;
}

export interface DiaryEntry {
  _id: string;
  characterId: string;
  title: string;
  content: string;
  flag?: boolean;
  entryDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface EncounterNote {
  _id: string;
  ownerCharacterId: string;
  targetCharacterId?: string;
  targetName: string;
  targetAvatar?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterGamingSession {
  _id: string;
  title: string;
  sessionType?: string;
  primaryLocation: string;
  sessionDate: string;
  startTime: string;
  endTime?: string;
  status: string;
  summary?: string;
  participants?: string[];
}

export interface CharacterChatScene {
  _id: string;
  characterId: string;
  sourceSceneId: string;
  locationId: string;
  locationName?: string;
  title: string;
  summary?: string;
  participants?: string[];
  startedAt: string;
  closedAt: string;
  createdAt: string;
  updatedAt: string;
  summaryEditedAt?: string;
}

// --- Diario classico ---

export function useDiaryEntries(characterId: string | undefined) {
  return useQuery({
    queryKey: ['character', characterId, 'diary-entries'],
    queryFn: () => unwrap(api.get<{ data: { entries: DiaryEntry[] } }>(`/game/characters/${characterId}/diary-entries`)),
    enabled: !!characterId
  });
}

export function useCreateDiaryEntry(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { title: string; content: string; entryDate?: string; flag?: boolean }) =>
      unwrap(api.post<{ data: { entry: DiaryEntry } }>(`/game/characters/${characterId}/diary-entries`, data)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'diary-entries'], refetchType: 'all' })
  });
}

export function useUpdateDiaryEntry(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ entryId, ...data }: { entryId: string; title?: string; content?: string; entryDate?: string; flag?: boolean }) =>
      unwrap(api.put<{ data: { entry: DiaryEntry } }>(`/game/characters/${characterId}/diary-entries/${entryId}`, data)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'diary-entries'], refetchType: 'all' })
  });
}

export function useDeleteDiaryEntry(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entryId: string) => api.delete(`/game/characters/${characterId}/diary-entries/${entryId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'diary-entries'], refetchType: 'all' })
  });
}

/** Interruttore della voce: aggiornamento ottimistico, senza rilettura (vedi regole) */
export function useToggleDiaryFlag(characterId: string) {
  const queryClient = useQueryClient();
  const queryKey = ['character', characterId, 'diary-entries'];
  return useMutation({
    mutationFn: ({ entryId, flag }: { entryId: string; flag: boolean }) =>
      api.put(`/game/characters/${characterId}/diary-entries/${entryId}`, { flag }),
    onMutate: async ({ entryId, flag }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ entries: DiaryEntry[] }>(queryKey);
      if (previous) {
        queryClient.setQueryData(queryKey, {
          entries: previous.entries.map((entry) => (entry._id === entryId ? { ...entry, flag } : entry))
        });
      }
      return { previous };
    },
    onError: (_error, _variables, context) => queryClient.setQueryData(queryKey, context?.previous)
  });
}

// --- Personaggi incontrati ---

export function useEncounters(characterId: string | undefined) {
  return useQuery({
    queryKey: ['character', characterId, 'encounters'],
    queryFn: () => unwrap(api.get<{ data: { encounters: EncounterNote[] } }>(`/game/characters/${characterId}/encounters`)),
    enabled: !!characterId
  });
}

export function useCreateEncounter(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { targetName: string; notes: string; targetCharacterId?: string }) =>
      unwrap(api.post<{ data: { encounter: EncounterNote } }>(`/game/characters/${characterId}/encounters`, data)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'encounters'], refetchType: 'all' })
  });
}

export function useUpdateEncounter(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ encounterId, notes }: { encounterId: string; notes: string }) =>
      unwrap(api.put<{ data: { encounter: EncounterNote } }>(`/game/characters/${characterId}/encounters/${encounterId}`, { notes })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'encounters'], refetchType: 'all' })
  });
}

export function useDeleteEncounter(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (encounterId: string) => api.delete(`/game/characters/${characterId}/encounters/${encounterId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'encounters'], refetchType: 'all' })
  });
}

// --- Role (sessioni) ---

export function useCharacterSessions(characterId: string | undefined) {
  return useQuery({
    queryKey: ['character', characterId, 'sessions'],
    queryFn: () => unwrap(api.get<{ data: { sessions: CharacterGamingSession[] } }>(`/game/characters/${characterId}/sessions`)),
    enabled: !!characterId
  });
}

export function useSessionTranscript(characterId: string, sessionId: string | undefined) {
  return useQuery({
    queryKey: ['character', characterId, 'sessions', sessionId, 'transcript'],
    queryFn: () => unwrap(api.get<{ data: { transcript: string; messageCount: number } }>(
      `/game/characters/${characterId}/sessions/${sessionId}/transcript`
    )),
    enabled: !!sessionId
  });
}

export async function downloadSessionTranscript(characterId: string, sessionId: string) {
  const result = await unwrap(api.get<{ data: { sessionTitle: string; sessionDate: string; messageCount: number; transcript: string } }>(
    `/game/characters/${characterId}/sessions/${sessionId}/transcript`
  ));

  downloadTranscriptFile(result.transcript, `giocata-${result.sessionTitle}`);
}

// --- Chat Scenes ("role" auto-segmentate dalla chat standard) ---

export function useCharacterChatScenes(characterId: string | undefined) {
  return useQuery({
    queryKey: ['character', characterId, 'chat-scenes'],
    queryFn: () => unwrap(api.get<{ data: { scenes: CharacterChatScene[] } }>(`/game/characters/${characterId}/chat-scenes`)),
    enabled: !!characterId
  });
}

export function useUpdateChatScene(characterId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sceneId, ...data }: { sceneId: string; title?: string; summary?: string }) =>
      unwrap(api.put<{ data: { scene: CharacterChatScene } }>(`/game/characters/${characterId}/chat-scenes/${sceneId}`, data)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'chat-scenes'] })
  });
}

export function useSceneTranscript(characterId: string, sceneId: string | undefined) {
  return useQuery({
    enabled: !!sceneId,
    queryKey: ['character', characterId, 'chat-scenes', sceneId, 'transcript'],
    queryFn: () => unwrap(api.get<{ data: { transcript: string; messageCount: number } }>(
      `/game/characters/${characterId}/chat-scenes/${sceneId}/transcript`
    )),
    // Un moderatore può dividere la scena: alla riapertura si rilegge.
    staleTime: 0
  });
}

/** `ready` il riassunto c'è; negli altri casi il campo si compila a mano. */
export type SceneSummaryStatus = 'ready' | 'locked' | 'pending' | 'private' | 'unavailable' | 'failed';

/** Chiede il riassunto di una giocata aperta: il primo partecipante che la apre lo genera per tutti. */
export function useRequestSceneSummary(characterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sceneId: string) =>
      unwrap(api.post<{ data: { status: SceneSummaryStatus; scene: CharacterChatScene } }>(
        `/game/characters/${characterId}/chat-scenes/${sceneId}/summary`
      )),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['character', characterId, 'chat-scenes'], exact: true })
  });
}

export async function downloadSceneTranscript(characterId: string, sceneId: string) {
  const result = await unwrap(api.get<{ data: { locationName?: string; startedAt: string; messageCount: number; transcript: string } }>(
    `/game/characters/${characterId}/chat-scenes/${sceneId}/transcript`
  ));

  const label = result.locationName
    ? `giocata a ${result.locationName}`
    : `giocata-${sceneId}`;
  downloadTranscriptFile(result.transcript, label);
}

function downloadTranscriptFile(transcript: string, label: string) {
  const blob = new Blob([transcript || '(nessun messaggio)'], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
