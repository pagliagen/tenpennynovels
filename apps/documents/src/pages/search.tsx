/**
 * /search?q=… — apre il pannello di ricerca con la query (è il target del
 * `SearchAction` nei dati strutturati).
 *
 * @module pages/search
 */

import { useRouter } from 'next/router';
import { useEffect } from 'react';

import { SEO } from '@/components/SEO';
import { useSearchContext } from '@/contexts/SearchContext';
import styles from '@/styles/pages/SearchPage.module.scss';

export default function SearchPage() {
  const router = useRouter();
  const q = typeof router.query.q === 'string' ? router.query.q : '';
  const { setQuery, focusField } = useSearchContext();

  useEffect(() => {
    if (!router.isReady) return;
    if (q) setQuery(q);
    else focusField();
    // Solo all'arrivo o quando cambia q: il campo poi è libero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, q]);

  return (
    <>
      <SEO
        title={q ? `Cerca: ${q} - Ten Penny Novels` : 'Cerca - Ten Penny Novels'}
        description="Cerca tra i documenti di ambientazione e regolamento"
        noindex
      />

      <div className={styles.page}>
        <h1>Ricerca documenti</h1>
        <button type="button" onClick={focusField}>
          {q ? 'Mostra i risultati' : 'Inizia a cercare'}
        </button>
      </div>
    </>
  );
}
