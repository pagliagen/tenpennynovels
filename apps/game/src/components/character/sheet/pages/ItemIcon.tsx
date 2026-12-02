'use client';

import { useState } from 'react';

import styles from '@/styles/components/character/sheet/Pages.module.scss';

/** Le quattro icone del mockup (viewBox 32) */
const PATHS = {
  book: 'M5 4H24Q27 4 27 7V28H8Q5 28 5 25ZM9 7V24H11V7ZM14 10H23V12H14ZM14 15H21V17H14Z',
  key: 'M21 3A8 8 0 0 1 27 17A8 8 0 0 1 18 18L9 27H4V22L15 12A8 8 0 0 1 21 3ZM22 7A3 3 0 1 0 22 13A3 3 0 1 0 22 7Z',
  candle: 'M14 13H21V28H14ZM12 28H23V30H12ZM17 2Q25 12 17 12Q10 11 17 2Z',
  letter: 'M3 7H29V25H3ZM4 8L16 18L28 8L27 7L16 15L5 7Z'
};

const BY_CATEGORY: Record<string, keyof typeof PATHS> = {
  tools: 'key',
  consumables: 'candle',
  medical: 'candle',
  documents: 'letter'
};

/** Molte immagini del catalogo non esistono: al loro posto l'icona della categoria */
export function ItemIcon({ url, category }: { url?: string; category?: string }): JSX.Element {
  const [broken, setBroken] = useState(false);

  return (
    <div className={styles.illustration}>
      {url && !broken ? (
        <img src={url} alt="" onError={() => setBroken(true)} />
      ) : (
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path fillRule="evenodd" d={PATHS[BY_CATEGORY[category ?? ''] ?? 'book']} />
        </svg>
      )}
    </div>
  );
}
