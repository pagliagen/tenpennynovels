/**
 * Pannello dei risultati, dentro l'area di lettura.
 *
 * @module components/search/SearchPanel
 */

import { useEffect } from 'react';

import { useSearchContext } from '@/contexts/SearchContext';
import { useAiStatus } from '@/hooks/useAiStatus';
import { MAX_SEARCH_RESULTS, type SearchResult } from '@/hooks/useSearch';
import { searchTerms, splitByTerms } from '@/lib/search/highlight';
import { hitKey } from '@/lib/search/hits';
import header from '@/styles/components/documents/DocumentDetail.module.scss';
import paper from '@/styles/components/documents/MainContent.module.scss';
import styles from '@/styles/components/SearchPanel.module.scss';
import { DOCUMENT_TYPE_CONFIGS, PUBLIC_DOCUMENT_TYPES, type DocumentType } from '@/types/document';

import { AIAnswerCard, AIAnswerSkeleton, AIEnrichmentBlock, AIReadingIndicator } from './LibrarianCards';
import { SEARCH_LIST_ID, searchOptionId } from './SearchField';

const SCOPES: Array<{ value: DocumentType | undefined; label: string }> = [
  { value: undefined, label: 'Tutti' },
  ...PUBLIC_DOCUMENT_TYPES.map((type) => ({ value: type, label: DOCUMENT_TYPE_CONFIGS[type].label })),
];

function Highlighted({ text, terms }: { text: string; terms: string[] }): JSX.Element {
  return (
    <>
      {splitByTerms(text, terms).map((segment, i) =>
        segment.match ? <mark key={i}>{segment.text}</mark> : <span key={i}>{segment.text}</span>
      )}
    </>
  );
}

function countLabel(results: number, documents: number): string {
  if (results >= MAX_SEARCH_RESULTS) return `Primi ${results} risultati`;
  return `${results} ${results === 1 ? 'risultato' : 'risultati'} in ${documents} ${documents === 1 ? 'documento' : 'documenti'}`;
}

function Hit({ hit, index, selected, terms, onOpen }: {
  hit: SearchResult;
  index: number;
  selected: boolean;
  terms: string[];
  onOpen: (hit: SearchResult) => void;
}): JSX.Element {
  return (
    <button
      type="button"
      id={searchOptionId(index)}
      role="option"
      aria-selected={selected}
      className={`${styles.hit} ${selected ? styles.selected : ''}`}
      onClick={() => onOpen(hit)}
    >
      <span className={styles.hitTitle}>
        <Highlighted text={hit.matchHeading || 'Introduzione'} terms={terms} />
      </span>
      {hit.document.content && (
        <span className={styles.snippet}>
          <Highlighted text={hit.document.content.replace(/<[^>]*>/g, '')} terms={terms} />
        </span>
      )}
      {hit.document.isDraft && <span className={styles.draft}>Bozza</span>}
    </button>
  );
}

export function SearchPanel(): JSX.Element {
  const search = useSearchContext();
  const { query, searchedQuery, groups, hits, cursor, scope } = search;
  const { aiAvailable } = useAiStatus();
  const terms = searchTerms(searchedQuery);

  useEffect(() => {
    if (cursor >= 0) document.getElementById(searchOptionId(cursor))?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const isBusy = search.isPending || search.isLoading;
  const hasAi = !!search.aiAnswer || search.aiLoading;

  let status = '';
  if (!search.isLongEnough) status = 'Scrivi almeno due caratteri';
  else if (isBusy) status = 'Ricerca in corso…';
  else if (!search.hasError) status = countLabel(hits.length, groups.length);

  return (
    <section className={`${paper.mainContainer} ${styles.panel}`} aria-label="Risultati di ricerca">
      <div className={styles.head}>
        <h1 className={header.stickyTitle}>
          <span className={header.titleDiamond}>✦</span>
          Risultati di ricerca
          <span className={header.titleDiamond}>✦</span>
        </h1>
        <button type="button" className={styles.close} onClick={search.close} aria-label="Chiudi i risultati">
          ✕
        </button>
      </div>

      <div className={styles.meta}>
        <span aria-live="polite">{status}</span>
        <div className={styles.scopes} role="group" aria-label="Filtra per sezione">
          {SCOPES.map((option) => (
            <button
              key={option.label}
              type="button"
              className={`${styles.scope} ${scope === option.value ? styles.scopeActive : ''}`}
              aria-pressed={scope === option.value}
              onClick={() => search.setScope(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.body}>
        {!search.isLongEnough && search.recent.length > 0 && (
          <div className={styles.recent}>
            <span>Ricerche recenti</span>
            {search.recent.map((value) => (
              <button key={value} type="button" className={styles.scope} onClick={() => search.setQuery(value)}>
                {value}
              </button>
            ))}
          </div>
        )}

        {search.aiLoading && !search.aiAnswer && <AIAnswerSkeleton />}
        {search.aiAnswer && <AIAnswerCard aiAnswer={search.aiAnswer} onOpen={search.markOpened} />}
        {search.aiEnrichments.map((enrichment) => (
          <AIEnrichmentBlock key={enrichment.step} enrichment={enrichment} onOpen={search.markOpened} />
        ))}
        {search.aiReading && search.aiLoading && (
          <AIReadingIndicator reading={search.aiReading} onOpen={search.markOpened} />
        )}

        {search.hasError && (
          <div className={styles.notice} role="alert">
            <p>La ricerca non è riuscita.</p>
            <button type="button" className={styles.scope} onClick={search.retry}>
              Riprova
            </button>
          </div>
        )}

        {search.isLongEnough && !isBusy && !search.hasError && !hasAi && hits.length === 0 && (
          <div className={styles.notice}>
            <p>
              Nessun risultato per «<strong>{query}</strong>».
            </p>
            <p>Prova con parole diverse{scope ? ' o cerca in «Tutti»' : ''}.</p>
          </div>
        )}

        {aiAvailable && search.isLongEnough && !search.isQuestion && !isBusy && (
          <p className={styles.ask}>
            Vuoi una risposta?{' '}
            <button type="button" className={styles.scope} onClick={() => search.setQuery(`${query.trim()}?`)}>
              Chiedi al Bibliotecario
            </button>
          </p>
        )}

        <div id={SEARCH_LIST_ID} role="listbox" aria-label="Corrispondenze" aria-busy={isBusy}>
          {groups.map((group) => {
            const first = group[0]!;
            return (
              <div key={first.document._id} role="group" aria-label={first.document.title}>
                <div className={styles.groupTitle}>
                  <h2>{first.document.title}</h2>
                  <small>
                    {DOCUMENT_TYPE_CONFIGS[first.route.type].label}
                    {first.route.subtypeTitle && ` › ${first.route.subtypeTitle}`}
                  </small>
                </div>
                {group.map((hit) => {
                  const index = hits.indexOf(hit);
                  return (
                    <Hit
                      key={hitKey(hit)}
                      hit={hit}
                      index={index}
                      selected={index === cursor}
                      terms={terms}
                      onOpen={search.openHit}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.footer}>
        <span><kbd>↑</kbd><kbd>↓</kbd> naviga</span>
        <span><kbd>↵</kbd> apri</span>
        <span><kbd>esc</kbd> chiudi</span>
      </div>
    </section>
  );
}
