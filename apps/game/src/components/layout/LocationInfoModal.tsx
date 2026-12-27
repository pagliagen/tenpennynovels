/**
 * Location Info Modal
 *
 * Popup shown when clicking the location display in the TopBar.
 * Shows the current location's name, description, and points of interest
 * (positions) with their own descriptions.
 *
 * @module components/layout/LocationInfoModal
 * @since 2.0.0
 */

'use client';

import { useEffect, useState } from 'react';

import { CuriosityReference } from '@/components/quickMap/CuriosityReference';
import { shuffle } from '@/components/quickMap/quickMapModel';
import type { LocationCuriosity } from '@/types/location';
import styles from '@/styles/components/LocationInfoModal.module.scss';
import { backdropClose } from '@/lib/utils/backdrop';

interface LocationPosition {
  name: string;
  description?: string;
  /** HTML sanificato dal backend (lista di permessi, immagini solo dalla nostra CDN). */
  descriptionHtml?: string | undefined;
  image?: string;
}

interface LocationInfoModalProps {
  locationName: string;
  description?: string;
  descriptionHtml?: string | undefined;
  descriptionImages?: string[];
  positions?: LocationPosition[];
  curiosities?: LocationCuriosity[];
  /** Etichetta italiana del livello di pericolosità («Zona sicura»). */
  dangerLabel?: string | undefined;
  /** Avviso temporaneo deciso dal master. */
  notice?: string | undefined;
  onClose: () => void;
}

export function LocationInfoModal({
  locationName,
  description,
  descriptionHtml,
  descriptionImages = [],
  positions = [],
  curiosities = [],
  dangerLabel,
  notice,
  onClose,
}: LocationInfoModalProps): JSX.Element {
  // Ordine casuale, deciso una volta per apertura (il modal si monta a ogni apertura):
  // non l'ordine del DB, e niente rimescolamento a ogni render.
  const [shuffledCuriosities] = useState(() => shuffle(curiosities));
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className={styles.overlay} role="presentation" onClick={backdropClose(onClose)}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2 className={styles.title}>{locationName}</h2>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Chiudi"
          >
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {dangerLabel && <p className={styles.danger}>{dangerLabel}</p>}

          {notice && (
            <p className={styles.notice} role="alert">
              <strong>Attenzione:</strong> {notice}
            </p>
          )}

          {(description || descriptionHtml || descriptionImages.length > 0) && (
            <div className={styles.descriptionRow}>
              {descriptionHtml ? (
                // HTML sanificato dal backend, come le curiosità: stessa lista di permessi.
                <div className={`${styles.description} ${styles.richText}`} dangerouslySetInnerHTML={{ __html: descriptionHtml }} />
              ) : (
                description && <p className={styles.description}>{description}</p>
              )}

              {descriptionImages.length > 0 && (
                <div className={styles.descriptionImages}>
                  {descriptionImages.map((src) => (
                    <img
                      key={src}
                      src={src}
                      alt={locationName}
                      className={styles.descriptionImage}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {positions.length > 0 && (
            <div className={styles.positionsSection}>
              <h3 className={styles.positionsTitle}>Punti d&apos;interesse</h3>
              <ul className={styles.positionsList}>
                {positions.map((position) => (
                  <li key={position.name} className={styles.positionItem}>
                    {position.image && (
                      <img
                        src={position.image}
                        alt={position.name}
                        className={styles.positionImage}
                      />
                    )}
                    <div className={styles.positionText}>
                      <div className={styles.positionName}>{position.name}</div>
                      {position.descriptionHtml ? (
                        <div className={`${styles.positionDescription} ${styles.richText}`} dangerouslySetInnerHTML={{ __html: position.descriptionHtml }} />
                      ) : (
                        position.description && <div className={styles.positionDescription}>{position.description}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {curiosities.length > 0 && (
            <div className={styles.positionsSection}>
              <h3 className={styles.positionsTitle}>Curiosità</h3>
              <ul className={styles.curiosityList}>
                {shuffledCuriosities.map((c) => (
                  <li key={c.reference} className={styles.curiosity}>
                    {c.quoteHtml ? (
                      // HTML sanificato dal backend (lista di permessi, immagini solo dalla nostra CDN), come la bacheca.
                      <blockquote className={`${styles.curiosityQuote} ${styles.curiosityRich}`} dangerouslySetInnerHTML={{ __html: c.quoteHtml }} />
                    ) : (
                      <blockquote className={styles.curiosityQuote}>{c.quote}</blockquote>
                    )}
                    <cite className={styles.curiosityCite}>
                      <CuriosityReference reference={c.reference} source={c.source} className={styles.curiosityLink} />
                    </cite>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
