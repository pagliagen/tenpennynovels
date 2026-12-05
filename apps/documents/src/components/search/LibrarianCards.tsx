/**
 * Schede della risposta del Bibliotecario.
 *
 * @module components/search/LibrarianCards
 */

import Link from 'next/link';

import type { AIAnswer, AIEnrichment, AIReading } from '@/hooks/useSearch';
import styles from '@/styles/components/SearchResults.module.scss';
import { DOCUMENT_TYPE_CONFIGS } from '@/types/document';
import { publicTypeForPath } from '@/utils/documentSection';

/** Si cerca su tutto: ogni fonte dichiara da quale sezione arriva. */
function sourceLabel(fullPath: string, title: string): string {
  const type = publicTypeForPath(fullPath);
  return type ? `${title} · ${DOCUMENT_TYPE_CONFIGS[type].label}` : title;
}

const PLACEHOLDER_TEXT =
  'Le antiche cronache narrano di eventi straordinari che hanno plasmato il destino di queste terre. ' +
  'I saggi custodiscono memorie che risalgono ad ere dimenticate, quando le forze primordiali ' +
  'si manifestavano con una potenza tale da mutare il corso stesso della storia. ' +
  'Nei tomi della biblioteca si celano risposte a domande che pochi osano formulare.';

export function AIAnswerSkeleton() {
  return (
    <div className={styles.aiAnswerCard}>
      <div className={styles.aiAnswerHeader}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a7 7 0 0 1 7 7c0 2.38-1.19 4.47-3 5.74V17a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-2.26C6.19 13.47 5 11.38 5 9a7 7 0 0 1 7-7Z" />
          <path d="M10 21h4" />
        </svg>
        <span>Il Bibliotecario sta pensando...</span>
      </div>
      <div className={styles.aiAnswerBlurred}>
        {PLACEHOLDER_TEXT}
      </div>
    </div>
  );
}

export function AIAnswerCard({ aiAnswer, onOpen }: { aiAnswer: AIAnswer; onOpen: (fullPath: string) => void }) {
  const seen = new Set<string>();
  const uniqueSources = aiAnswer.sources.filter(s => {
    const key = s.fullPath || s.title || s.heading;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return (
    <div className={`${styles.aiAnswerCard} ${styles.aiAnswerRevealed}`}>
      <div className={styles.aiAnswerHeader}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a7 7 0 0 1 7 7c0 2.38-1.19 4.47-3 5.74V17a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-2.26C6.19 13.47 5 11.38 5 9a7 7 0 0 1 7-7Z" />
          <path d="M10 21h4" />
        </svg>
        <span>Il Bibliotecario risponde...</span>
      </div>

      <div className={styles.aiAnswerText}>
        <div>{aiAnswer.answer}</div>
      </div>

      {uniqueSources.length > 0 && (
        <div className={styles.aiSources}>
          <span className={styles.aiSourcesLabel}>Riferimenti:</span>
          {uniqueSources.map((source, i) => (
            source.fullPath ? (
              <Link
                key={i}
                href={source.fullPath}
                className={styles.aiSourceLink}
                onClick={() => onOpen(source.fullPath!)}
              >
                {sourceLabel(source.fullPath, source.title || source.heading)}
              </Link>
            ) : (
              <span key={i} className={styles.aiSourceLink}>
                {source.title || source.heading}
              </span>
            )
          ))}
        </div>
      )}
    </div>
  );
}

export function AIEnrichmentBlock({ enrichment, onOpen }: { enrichment: AIEnrichment; onOpen: (fullPath: string) => void }) {
  return (
    <div className={styles.aiEnrichmentBlock}>
      <div className={styles.aiEnrichmentHeader}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
        <span>Ho trovato altre info in </span>
        {enrichment.source.fullPath ? (
          <Link
            href={enrichment.source.fullPath}
            className={styles.aiSourceLink}
            onClick={() => onOpen(enrichment.source.fullPath)}
          >
            {sourceLabel(enrichment.source.fullPath, enrichment.source.title)}
          </Link>
        ) : (
          <strong>{enrichment.source.title}</strong>
        )}
      </div>
      <div className={styles.aiEnrichmentText}>
        {enrichment.enrichment}
      </div>
    </div>
  );
}

export function AIReadingIndicator({ reading, onOpen }: { reading: AIReading; onOpen: (fullPath: string) => void }) {
  return (
    <div className={styles.aiReadingIndicator}>
      <div className={styles.aiReadingDots}>
        <span /><span /><span />
      </div>
      <span>Sto leggendo </span>
      {reading.fullPath ? (
        <Link
          href={reading.fullPath}
          className={styles.aiSourceLink}
          onClick={() => onOpen(reading.fullPath)}
        >
          {sourceLabel(reading.fullPath, reading.title)}
        </Link>
      ) : (
        <strong>{reading.title}</strong>
      )}
      <span>...</span>
    </div>
  );
}
