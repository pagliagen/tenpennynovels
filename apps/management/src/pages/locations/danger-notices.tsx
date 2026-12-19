/**
 * Pericolosità e avvisi delle location: due tab con una tabella semplice ciascuna.
 */
import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import classNames from 'classnames';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { DangerTable, NoticeTable } from '@/components/locations/DangerNoticeTables';
import { useLocationDangerLevels, useLocationHierarchy } from '@/hooks/api/useLocations';
import { flattenLocations } from '@/lib/locationDescriptive';
import styles from '@/styles/pages/LocationDescriptive.module.scss';

type Tab = 'danger' | 'notices';

export default function LocationDangerNotices() {
  const [tab, setTab] = useState<Tab>('danger');
  const [dangerFilter, setDangerFilter] = useState('all');
  const [onlyWithNotice, setOnlyWithNotice] = useState(false);

  const { data: hierarchy, isLoading, error } = useLocationHierarchy();
  const { data: levels } = useLocationDangerLevels();
  const [search, setSearch] = useState('');
  const allRows = useMemo(() => flattenLocations(hierarchy?.tree ?? []), [hierarchy]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? allRows.filter((r) => `${r.name} ${r.path}`.toLowerCase().includes(q)) : allRows;
  }, [allRows, search]);

  return (
    <ManagementLayout>
      <Head>
        <title>Pericolosità e avvisi · Ten Penny Novels</title>
      </Head>

      <div className={styles.page}>
        <header className={styles.header}>
          <h1>Pericolosità e avvisi</h1>
          <p>Il livello di pericolosità e l&apos;avviso temporaneo di ogni location, come li vedono giocatori e bot.</p>
        </header>

        <div className={styles.tabs} role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'danger'}
            className={classNames(styles.tab, { [styles.tabActive]: tab === 'danger' })}
            onClick={() => setTab('danger')}
          >
            Pericolosità
          </button>
          <button
            role="tab"
            aria-selected={tab === 'notices'}
            className={classNames(styles.tab, { [styles.tabActive]: tab === 'notices' })}
            onClick={() => setTab('notices')}
          >
            Avvisi
          </button>
        </div>

        <div className={styles.toolbar}>
          <input
            type="search"
            aria-label="Cerca una location"
            placeholder="Cerca una location…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {tab === 'danger' ? (
            <select aria-label="Filtra per livello" value={dangerFilter} onChange={(e) => setDangerFilter(e.target.value)}>
              <option value="all">Tutti i livelli</option>
              {(levels ?? []).map((l) => (
                <option key={l.level} value={l.level}>{l.label}</option>
              ))}
            </select>
          ) : (
            <label>
              <input type="checkbox" checked={onlyWithNotice} onChange={(e) => setOnlyWithNotice(e.target.checked)} />{' '}
              Solo con avviso
            </label>
          )}
        </div>

        {error ? (
          <p className={styles.empty}>Errore nel caricamento delle location.</p>
        ) : isLoading ? (
          <p className={styles.loading}>Caricamento...</p>
        ) : tab === 'danger' ? (
          <DangerTable rows={rows} filter={dangerFilter} />
        ) : (
          <NoticeTable rows={rows} onlyWithNotice={onlyWithNotice} />
        )}
      </div>
    </ManagementLayout>
  );
}
