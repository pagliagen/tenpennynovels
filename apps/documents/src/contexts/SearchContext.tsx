/**
 * Stato condiviso della ricerca: campo in testata, pannello dei risultati,
 * sidebar e documento aperto leggono tutti da qui.
 *
 * @module contexts/SearchContext
 */

import { useRouter } from 'next/router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useSearchState, type SearchResult } from '@/hooks/useSearch';
import { searchTerms } from '@/lib/search/highlight';
import { groupHits, hitKey, moveCursor, pathnameOf } from '@/lib/search/hits';

const RECENT_KEY = 'tp-doc-recent-searches';
const MAX_RECENT = 5;

function readRecent(): string[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function useSearchController() {
  const router = useRouter();
  const search = useSearchState();
  const { query, results, isOpen, open, close } = search;
  const inputRef = useRef<HTMLInputElement>(null);

  const [selection, setSelection] = useState({ signature: '', index: -1 });
  /** Indirizzo aperto dalla ricerca: una corrispondenza o una fonte del Bibliotecario. */
  const [openedPath, setOpenedPath] = useState<string | null>(null);
  /** Cambia a ogni apertura di una corrispondenza, anche se l'URL è lo stesso. */
  const [jump, setJump] = useState(0);
  // Sul server è vuoto: le recenti compaiono solo a pannello aperto, quindi lato client.
  const [recent, setRecent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readRecent()));

  const groups = useMemo(() => groupHits<SearchResult>(results), [results]);
  const hits = useMemo(() => groups.flat(), [groups]);
  const hitSignature = hits.map(hitKey).join('|');

  // Una selezione fatta su un altro elenco non vale più.
  const cursor = selection.signature === hitSignature ? selection.index : -1;

  const remember = useCallback((value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setRecent((previous) => {
      const next = [trimmed, ...previous.filter((v) => v !== trimmed)].slice(0, MAX_RECENT);
      try {
        sessionStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // storage non disponibile: le recenti restano in memoria
      }
      return next;
    });
  }, []);

  /** Segna questo indirizzo come aperto dalla ricerca, senza navigare. */
  const markOpened = useCallback(
    (fullPath: string) => {
      setOpenedPath(fullPath);
      setJump((n) => n + 1);
      remember(query);
      close();
      inputRef.current?.blur();
    },
    [query, remember, close]
  );

  const openHit = useCallback(
    (hit: SearchResult) => {
      markOpened(hit.route.fullPath);
      void router.push(hit.route.fullPath);
    },
    [markOpened, router]
  );

  // Una fonte del Bibliotecario può non comparire in lista: resta -1.
  const activeIndex = hits.findIndex((h) => h.route.fullPath === openedPath);
  const activeHit = hits[activeIndex];
  // Si "legge dalla ricerca" solo sulla pagina aperta da lì: navigando altrove
  // sidebar e barra tornano da sole al menu.
  const isReading =
    !!openedPath && search.isLongEnough && pathnameOf(router.asPath) === pathnameOf(openedPath);

  const stepHit = useCallback(
    (delta: 1 | -1) => {
      const next = hits[activeIndex + delta];
      if (next) openHit(next);
    },
    [hits, activeIndex, openHit]
  );

  const exitReading = useCallback(() => setOpenedPath(null), []);

  const moveSelection = useCallback(
    (delta: 1 | -1) =>
      setSelection((current) => {
        const index = current.signature === hitSignature ? current.index : -1;
        return { signature: hitSignature, index: moveCursor(index, delta, hits.length) };
      }),
    [hits.length, hitSignature]
  );

  const focusField = useCallback(() => {
    open();
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [open]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusField();
      } else if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        close();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [focusField, isOpen, close]);

  // Un evento del router e non un effect su asPath: così al montaggio di /search
  // il pannello appena aperto non viene richiuso.
  useEffect(() => {
    function handleRouteChange(_url: string, { shallow }: { shallow: boolean }) {
      if (!shallow) close();
    }
    router.events.on('routeChangeStart', handleRouteChange);
    return () => router.events.off('routeChangeStart', handleRouteChange);
  }, [router.events, close]);

  const terms = openedPath ? searchTerms(search.searchedQuery).join(' ') : '';

  return {
    ...search,
    inputRef,
    groups,
    hits,
    cursor,
    moveSelection,
    openHit,
    markOpened,
    activeHit,
    activeIndex,
    isReading,
    stepHit,
    exitReading,
    focusField,
    recent,
    jump,
    /** Parole da evidenziare nel documento, separate da spazio (stringa = dipendenza stabile). */
    highlightTerms: isReading ? terms : '',
  };
}

type SearchController = ReturnType<typeof useSearchController>;

const SearchContext = createContext<SearchController | null>(null);

export function SearchProvider({ children }: { children: ReactNode }): JSX.Element {
  const controller = useSearchController();
  return <SearchContext.Provider value={controller}>{children}</SearchContext.Provider>;
}

export function useSearchContext(): SearchController {
  const context = useContext(SearchContext);
  if (!context) throw new Error('useSearchContext richiede SearchProvider');
  return context;
}

/** Per i componenti usati anche fuori dal layout (anteprima del gestionale). */
export function useOptionalSearchContext(): SearchController | null {
  return useContext(SearchContext);
}
