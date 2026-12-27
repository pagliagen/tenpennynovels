import { useQuery } from '@tanstack/react-query';
import { useState, useCallback, useEffect, useRef } from 'react';

import { API_CONFIG } from '@/constants/config';
import { api } from '@/lib/api/client';
import type { DocumentType } from '@/types/document';
import { logger } from '@common/logger';

const SEARCH_DEBOUNCE_MS = 400;
export const MIN_QUERY_LENGTH = 2;
/** Tetto del backend (`displayLimit` in DocumentController.semanticSearch). */
export const MAX_SEARCH_RESULTS = 10;

// --- Question detection (mirrors backend questionDetector.ts) ---

const QUESTION_PREFIXES = [
  'chi', 'cosa', 'come', 'dove', 'quando', 'perché', 'perche',
  "qual è", "qual'è", 'quale', 'quali', 'quanti', 'quante', 'quanto', 'quanta',
  'che cosa', "che cos'è",
];

const REQUEST_PREFIXES = [
  'mi trovi', 'mi dici', 'mi spieghi', 'mi puoi', 'mi potresti',
  'mi dai', 'mi daresti', 'mi fai', 'mi faresti',
  'dimmi', 'spiegami', 'elencami', 'parlami', 'descrivi', 'raccontami',
  'trovami', 'dammi', 'fammi',
  'puoi dirmi', 'puoi spiegarmi', 'puoi trovarmi', 'puoi darmi',
  'vorrei sapere', 'voglio sapere',
  'mi aiuti', 'mi puoi aiutare', 'mi potresti aiutare', 'puoi aiutarmi',
  'puoi darmi una mano', 'mi daresti una mano', 'puoi aiutare', 'aiutami',
];

const ALL_PREFIXES = [...QUESTION_PREFIXES, ...REQUEST_PREFIXES];

function isQuestion(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 5) return false;
  if (trimmed.endsWith('?')) return true;
  const lower = trimmed.toLowerCase();
  return ALL_PREFIXES.some(prefix => lower.startsWith(prefix + ' '));
}

// --- Types ---

export interface SearchResult {
  document: {
    _id: string;
    slug: string;
    title: string;
    content: string;
    tags: string[];
    isDraft: boolean;
  };
  route: {
    path: string;
    type: DocumentType;
    subtypeTitle: string;
    anchor: string;
    fullPath: string;
  };
  matchLevel: number;
  matchHeading: string;
  similarity: number;
  matchScore: string;
}

interface AIAnswerSource {
  heading: string;
  slug?: string;
  fullPath?: string;
  title?: string;
  used: boolean;
}

export interface AIAnswer {
  answer: string;
  sources: AIAnswerSource[];
  model?: string;
}

export interface AIEnrichment {
  enrichment: string;
  source: {
    title: string;
    fullPath: string;
  };
  step: number;
}

export interface AIReading {
  title: string;
  fullPath: string;
}

interface SearchResponse {
  results: SearchResult[];
  totalResults: number;
  query: string;
}

interface UseSearchOptions {
  type?: DocumentType;
  limit?: number;
  minSimilarity?: number;
  enabled?: boolean;
}

/**
 * Semantic search hook for non-question queries (standard JSON response).
 */
export function useSearch(query: string = '', options: UseSearchOptions = {}) {
  const { type, limit = MAX_SEARCH_RESULTS, minSimilarity = 0.3, enabled = true } = options;

  const queryKey = ['search', query, type, limit, minSimilarity];

  const queryResult = useQuery({
    queryKey,
    queryFn: async () => {
      if (!query || query.trim().length < 2) {
        return { results: [], totalResults: 0, query: '' };
      }

      const params = new URLSearchParams({
        q: query.trim(),
        limit: limit.toString(),
        minSimilarity: minSimilarity.toString(),
      });

      if (type) {
        params.append('type', type);
      }

      const response = await api.get<{ data: SearchResponse }>(
        `/documents/semantic-search?${params.toString()}`
      );

      return response.data;
    },
    enabled: enabled && query.trim().length >= 2 && !isQuestion(query),
    // Mentre si digita restano i risultati precedenti, ma mai quelli di un altro ambito.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === type ? previous : undefined),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  return queryResult;
}

/**
 * Parse an SSE text chunk into individual events.
 * Handles partial chunks by tracking buffer state.
 */
function parseSSEEvents(buffer: string): { events: Array<{ event: string; data: string }>; remaining: string } {
  const events: Array<{ event: string; data: string }> = [];
  const blocks = buffer.split('\n\n');
  const remaining = blocks.pop() || '';

  for (const block of blocks) {
    if (!block.trim() || block.trim().startsWith(':')) continue;

    let event = 'message';
    let data = '';

    for (const line of block.split('\n')) {
      if (line.startsWith('event: ')) {
        event = line.slice(7).trim();
      } else if (line.startsWith('data: ')) {
        data = line.slice(6);
      }
    }

    if (data) {
      events.push({ event, data });
    }
  }

  return { events, remaining };
}

/**
 * SSE search hook using fetch + ReadableStream.
 * More robust than EventSource for cross-origin + React StrictMode.
 */
function useSSESearch(query: string, options: UseSearchOptions = {}) {
  const { type, limit = MAX_SEARCH_RESULTS, minSimilarity = 0.3, enabled = true } = options;

  const [results, setResults] = useState<SearchResult[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [aiAnswer, setAiAnswer] = useState<AIAnswer | undefined>();
  const [aiEnrichments, setAiEnrichments] = useState<AIEnrichment[]>([]);
  const [aiReading, setAiReading] = useState<AIReading | undefined>();
  const [aiLoading, setAiLoading] = useState(false);
  const [aiComplete, setAiComplete] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const resultsTypeRef = useRef<DocumentType | undefined>(type);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled || !query || query.trim().length < 2 || !isQuestion(query)) {
      abortRef.current?.abort();
      abortRef.current = null;
      setResults([]);
      setTotalResults(0);
      setAiAnswer(undefined);
      setAiEnrichments([]);
      setAiReading(undefined);
      setAiLoading(false);
      setAiComplete(false);
      setIsLoading(false);
      setError(false);
      return;
    }

    abortRef.current?.abort();

    const abortController = new AbortController();
    abortRef.current = abortController;

    // La risposta vecchia sparisce subito; la lista resta fino a quella nuova,
    // tranne quando cambia l'ambito.
    if (resultsTypeRef.current !== type) {
      resultsTypeRef.current = type;
      setResults([]);
      setTotalResults(0);
    }
    setError(false);
    setAiAnswer(undefined);
    setAiEnrichments([]);
    setAiReading(undefined);
    setAiLoading(true);
    setAiComplete(false);
    setIsLoading(true);

    const params = new URLSearchParams({
      q: query.trim(),
      limit: limit.toString(),
      minSimilarity: minSimilarity.toString(),
    });
    if (type) {
      params.append('type', type);
    }

    const url = `${API_CONFIG.BASE_URL}/documents/semantic-search?${params.toString()}`;
    const t0 = Date.now();

    void (async () => {
      try {
        const response = await fetch(url, {
          credentials: 'include',
          headers: { 'Accept': 'text/event-stream' },
          signal: abortController.signal,
        });

        if (!response.ok || !response.body) {
          logger.error('[SSE] Risposta non valida', { status: response.status });
          setError(true);
          setResults([]);
          setAiLoading(false);
          setIsLoading(false);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          sseBuffer += decoder.decode(value, { stream: true });
          const { events, remaining } = parseSSEEvents(sseBuffer);
          sseBuffer = remaining;

          for (const { event, data } of events) {
            logger.debug(`[SSE] +${Date.now() - t0}ms event: ${event}`);

            if (event === 'results') {
              try {
                const parsed = JSON.parse(data);
                setResults(parsed.data?.results || []);
                setTotalResults(parsed.data?.totalResults || 0);
                setIsLoading(false);
              } catch { /* skip */ }
            } else if (event === 'ai_answer') {
              try {
                const parsed = JSON.parse(data);
                setAiAnswer({
                  answer: parsed.answer,
                  sources: parsed.sources || [],
                  model: parsed.model,
                });
              } catch { /* skip */ }
            } else if (event === 'ai_reading') {
              try {
                const parsed = JSON.parse(data);
                setAiReading({
                  title: parsed.title,
                  fullPath: parsed.fullPath,
                });
              } catch { /* skip */ }
            } else if (event === 'ai_enrichment') {
              try {
                const parsed = JSON.parse(data);
                setAiReading(undefined);
                setAiEnrichments(prev => [...prev, {
                  enrichment: parsed.enrichment,
                  source: {
                    title: parsed.source?.title || '',
                    fullPath: parsed.source?.fullPath || '',
                  },
                  step: parsed.step,
                }]);
              } catch { /* skip */ }
            } else if (event === 'complete') {
              setAiReading(undefined);
              setAiLoading(false);
              setAiComplete(true);
            }
          }
        }

        setAiReading(undefined);
        setAiLoading(false);
        setAiComplete(true);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        logger.error('[SSE] Errore di rete', { error: err });
        setError(true);
        setAiLoading(false);
        setIsLoading(false);
      }
    })();

    return () => {
      abortController.abort();
    };
  }, [query, type, limit, minSimilarity, enabled, attempt]);

  return {
    results,
    totalResults,
    aiAnswer,
    aiEnrichments,
    aiReading,
    aiLoading,
    aiComplete,
    isLoading,
    error,
    retry,
  };
}

/**
 * Stato della ricerca. Va istanziato una volta sola (SearchProvider): ogni
 * istanza in più ripeterebbe la richiesta, e con le domande la chiamata al modello.
 *
 * Chiudere il pannello (`close`) conserva query e risultati; li azzera solo `clear`.
 */
export function useSearchState() {
  const [query, setQueryValue] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  /** `undefined` = tutta la documentazione. */
  const [scope, setScope] = useState<DocumentType | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timerRef.current);
  }, [query]);

  const isQuestionQuery = isQuestion(debouncedQuery);
  const searchEnabled = debouncedQuery.trim().length >= MIN_QUERY_LENGTH;

  const standardSearch = useSearch(debouncedQuery, {
    type: scope,
    enabled: searchEnabled && !isQuestionQuery,
  });

  const sseSearch = useSSESearch(debouncedQuery, {
    type: scope,
    enabled: searchEnabled && isQuestionQuery,
  });

  const setQuery = useCallback((newQuery: string) => {
    setQueryValue(newQuery);
    setIsOpen(true);
  }, []);

  /** Cerca subito, senza aspettare il debounce. */
  const submit = useCallback(() => {
    clearTimeout(timerRef.current);
    setDebouncedQuery(query);
    setIsOpen(true);
  }, [query]);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const clear = useCallback(() => {
    clearTimeout(timerRef.current);
    setQueryValue('');
    setDebouncedQuery('');
  }, []);

  const isLongEnough = query.trim().length >= MIN_QUERY_LENGTH;
  const isPending = isLongEnough && query !== debouncedQuery;
  const active = isQuestionQuery
    ? {
        results: sseSearch.results,
        isLoading: sseSearch.isLoading,
        hasError: sseSearch.error,
        retry: sseSearch.retry,
      }
    : {
        results: standardSearch.data?.results ?? [],
        isLoading: standardSearch.isLoading,
        hasError: standardSearch.isError,
        retry: () => void standardSearch.refetch(),
      };

  return {
    query,
    searchedQuery: debouncedQuery,
    setQuery,
    submit,
    isOpen,
    open,
    close,
    clear,
    scope,
    setScope,
    isLongEnough,
    isQuestion: isQuestionQuery,
    isPending,
    results: isLongEnough && searchEnabled ? active.results : [],
    isLoading: isLongEnough && active.isLoading,
    hasError: isLongEnough && !isPending && active.hasError,
    retry: active.retry,
    aiAnswer: isQuestionQuery && !isPending ? sseSearch.aiAnswer : undefined,
    aiEnrichments: isQuestionQuery && !isPending ? sseSearch.aiEnrichments : [],
    aiReading: isQuestionQuery && !isPending ? sseSearch.aiReading : undefined,
    aiLoading: isQuestionQuery && !isPending && sseSearch.aiLoading,
  };
}
