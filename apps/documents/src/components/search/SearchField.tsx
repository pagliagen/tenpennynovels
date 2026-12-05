/**
 * L'unico campo di ricerca del sito, in testata.
 *
 * @module components/search/SearchField
 */

import { useSearchContext } from '@/contexts/SearchContext';

export const SEARCH_LIST_ID = 'search-results';
export const searchOptionId = (index: number) => `search-hit-${index}`;

interface SearchFieldProps {
  placeholder: string;
  className: string | undefined;
  wrapperClassName: string | undefined;
  clearClassName: string | undefined;
  autoFocus?: boolean;
}

export function SearchField({ placeholder, className, wrapperClassName, clearClassName, autoFocus }: SearchFieldProps): JSX.Element {
  const { query, setQuery, submit, clear, isOpen, open, recent, hits, cursor, moveSelection, openHit, inputRef } =
    useSearchContext();

  /** A campo vuoto e senza ricerche recenti non c'è nulla da mostrare. */
  const openIfUseful = () => {
    if (query || recent.length > 0) open();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) open();
      else moveSelection(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = isOpen ? hits[cursor] : undefined;
      if (selected) openHit(selected);
      else submit();
    }
  };

  return (
    <div className={wrapperClassName}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Cerca nei documenti"
        aria-expanded={isOpen}
        aria-controls={SEARCH_LIST_ID}
        aria-autocomplete="list"
        aria-activedescendant={isOpen && cursor >= 0 ? searchOptionId(cursor) : undefined}
        className={className}
        placeholder={placeholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={openIfUseful}
        onClick={openIfUseful}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
      />
      {query && (
        <button
          type="button"
          className={clearClassName}
          onClick={() => {
            clear();
            inputRef.current?.focus();
          }}
          aria-label="Svuota la ricerca"
        >
          ✕
        </button>
      )}
    </div>
  );
}
