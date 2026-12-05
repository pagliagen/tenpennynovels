/**
 * Elenco delle corrispondenze nella sidebar, mentre si legge da una ricerca.
 *
 * @module components/search/SearchMatches
 */

import { useSearchContext } from '@/contexts/SearchContext';
import { hitKey } from '@/lib/search/hits';
import styles from '@/styles/components/SearchMatches.module.scss';

export function SearchMatches(): JSX.Element {
  const { groups, activeHit, openHit, exitReading, focusField, query, open, aiAnswer, aiLoading } = useSearchContext();
  const activeKey = activeHit ? hitKey(activeHit) : null;

  return (
    <div className={styles.matches}>
      <button type="button" className={styles.action} onClick={exitReading}>
        ← Torna al menu
      </button>
      {(aiAnswer || aiLoading) && (
        // La risposta sta in cima al pannello: riaprirlo non rifà la richiesta.
        <button type="button" className={styles.librarian} onClick={open}>
          ← Risposta del Bibliotecario
        </button>
      )}
      <button type="button" className={styles.action} onClick={focusField}>
        «{query}» ✎
      </button>

      {groups.map((group) => (
        <div key={group[0]!.document._id}>
          <h3 className={styles.document}>{group[0]!.document.title}</h3>
          {group.map((hit) => (
            <button
              key={hitKey(hit)}
              type="button"
              className={`${styles.hit} ${hitKey(hit) === activeKey ? styles.active : ''}`}
              aria-current={hitKey(hit) === activeKey}
              onClick={() => openHit(hit)}
            >
              {hit.matchHeading || 'Introduzione'}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
