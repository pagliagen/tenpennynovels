/**
 * Area di lettura: la pagina resta montata sotto il pannello (così non perde
 * lo scorrimento) e, aperta una corrispondenza, compare la barra di navigazione.
 *
 * @module components/search/SearchStage
 */

import type { ReactNode } from 'react';

import { useSearchContext } from '@/contexts/SearchContext';
import styles from '@/styles/components/SearchPanel.module.scss';

import { SearchPanel } from './SearchPanel';

export function SearchStage({ children }: { children: ReactNode }): JSX.Element {
  const { isOpen, isReading, activeIndex, hits, stepHit, exitReading, focusField } = useSearchContext();

  return (
    <>
      <div className={isOpen ? styles.pageHidden : styles.page}>{children}</div>

      {isOpen && <SearchPanel />}

      {!isOpen && isReading && (
        <nav className={styles.resultBar} aria-label="Corrispondenze della ricerca">
          <button type="button" onClick={focusField}>
            {activeIndex >= 0 ? `${activeIndex + 1} di ${hits.length}` : 'Risultati'}
          </button>
          <button type="button" onClick={() => stepHit(-1)} disabled={activeIndex <= 0}>
            ‹ Precedente
          </button>
          <button type="button" onClick={() => stepHit(1)} disabled={activeIndex >= hits.length - 1}>
            Successivo ›
          </button>
          <button type="button" onClick={exitReading} aria-label="Esci dalla ricerca">
            ✕
          </button>
        </nav>
      )}
    </>
  );
}
