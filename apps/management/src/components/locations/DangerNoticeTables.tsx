/**
 * Tabelle semplici di pericolosità e avvisi: una riga per location, salvataggio per cella.
 * Il salvataggio è ottimistico (`useUpdateLocationDescriptive`): in caso di errore la cella torna com'era.
 */
import React, { useState } from 'react';
import { useLocationDangerLevels, useUpdateLocationDescriptive } from '@/hooks/api/useLocations';
import { useNotificationStore } from '@/store/notificationStore';
import type { LocationRow } from '@/lib/locationDescriptive';
import type { LocationDescriptivePatch } from '@/types/api/Location';
import styles from '@/styles/pages/LocationDescriptive.module.scss';

export const NOTICE_MAX = 300;

const LEVEL_LABEL: Record<string, string> = {
  root: 'Root',
  district: 'Distretto',
  quartiere: 'Quartiere',
  location: 'Location'
};

/** Salva una modifica e avvisa se fallisce. */
function useSaveDescriptive(): (id: string, patch: LocationDescriptivePatch) => void {
  const { mutate } = useUpdateLocationDescriptive();
  const addNotification = useNotificationStore((s) => s.addNotification);
  return (id, patch) =>
    mutate(
      { id, patch },
      {
        onError: (error) =>
          addNotification({
            type: 'error',
            message: error instanceof Error ? error.message : 'Errore nel salvataggio'
          })
      }
    );
}

function LocationCell({ row }: { row: LocationRow }): React.ReactElement {
  return (
    <td>
      {row.name}
      {row.path && <span className={styles.path}>{row.path}</span>}
    </td>
  );
}

export function DangerTable({ rows, filter }: { rows: LocationRow[]; filter: string }): React.ReactElement {
  const { data: levels, isLoading, error } = useLocationDangerLevels();
  const save = useSaveDescriptive();
  const shown = filter === 'all' ? rows : rows.filter((r) => r.dangerLevel === filter);

  if (error) return <p className={styles.empty}>Livelli di pericolosità non disponibili.</p>;
  if (shown.length === 0) return <p className={styles.empty}>Nessuna location.</p>;

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Location</th>
          <th>Livello</th>
          <th>Pericolosità</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((row) => (
          <tr key={row._id}>
            <LocationCell row={row} />
            <td>{LEVEL_LABEL[row.locationLevel] ?? row.locationLevel}</td>
            <td>
              <select
                aria-label={`Pericolosità di ${row.name}`}
                disabled={isLoading}
                value={row.dangerLevel}
                onChange={(e) => save(row._id, { dangerLevel: e.target.value })}
              >
                {(levels ?? []).map((l) => (
                  <option key={l.level} value={l.level}>{l.label}</option>
                ))}
              </select>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NoticeRow({ row }: { row: LocationRow }): React.ReactElement {
  const save = useSaveDescriptive();
  const [draft, setDraft] = useState(row.notice);
  const changed = draft.trim() !== row.notice;

  return (
    <tr>
      <LocationCell row={row} />
      <td>
        <div className={styles.noticeCell}>
          <input
            aria-label={`Avviso di ${row.name}`}
            value={draft}
            maxLength={NOTICE_MAX}
            placeholder="Nessun avviso"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && changed) save(row._id, { notice: draft.trim() });
            }}
          />
          <button
            type="button"
            className={styles.smallBtn}
            disabled={!changed}
            onClick={() => save(row._id, { notice: draft.trim() })}
          >
            Salva
          </button>
          <button
            type="button"
            className={`${styles.smallBtn} ${styles.secondary}`}
            disabled={row.notice === '' && draft === ''}
            onClick={() => {
              setDraft('');
              if (row.notice !== '') save(row._id, { notice: '' });
            }}
          >
            Rimuovi
          </button>
        </div>
      </td>
    </tr>
  );
}

export function NoticeTable({ rows, onlyWithNotice }: { rows: LocationRow[]; onlyWithNotice: boolean }): React.ReactElement {
  const shown = onlyWithNotice ? rows.filter((r) => r.notice !== '') : rows;
  if (shown.length === 0) return <p className={styles.empty}>Nessuna location.</p>;

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Location</th>
          <th>Avviso (max {NOTICE_MAX} caratteri, resta finché non lo rimuovi)</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((row) => (
          // La chiave include l'avviso salvato: se cambia dall'esterno la bozza si riallinea.
          <NoticeRow key={`${row._id}:${row.notice}`} row={row} />
        ))}
      </tbody>
    </table>
  );
}
