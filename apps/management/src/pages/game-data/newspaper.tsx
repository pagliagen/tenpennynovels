/**
 * Giornale
 *
 * Notizie di testo che i giocatori vedono nella sidebar del gioco, sotto «THE VOICES OF LONDON»
 * (un'icona di giornale per notizia, il testo sta nel tooltip). Le date sono REALI: la data di gioco
 * è quella reale con l'anno fisso. La fine è facoltativa: senza, la notizia resta finché non la si toglie.
 * Anche i bot dei personaggi conoscono le notizie attive e ne parlano quando qualcuno chiede cosa succede in città.
 */

import Head from 'next/head';
import React, { useState } from 'react';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { Modal } from '@/components/shared/Modal';
import { useCreateNewspaperItem, useDeleteNewspaperItem, useNewspaper, useUpdateNewspaperItem } from '@/hooks/api/useNewspaper';
import { useConfirm } from '@/hooks/useConfirm';
import { useNotificationStore } from '@/store/notificationStore';
import { NEWSPAPER_TEXT_MAX, type NewspaperItem, type NewspaperStatus } from '@/lib/api/newspaper';
import styles from '@/styles/pages/Newspaper.module.scss';

const STATUS_LABELS: Record<NewspaperStatus, string> = {
  scheduled: 'Programmata',
  active: 'Attiva',
  expired: 'Scaduta',
};

const TABS: { key: NewspaperStatus | 'all'; label: string }[] = [
  { key: 'active', label: 'Attive' },
  { key: 'scheduled', label: 'Programmate' },
  { key: 'expired', label: 'Scadute' },
  { key: 'all', label: 'Tutte' },
];

const formatDate = (value: string): string => new Date(value).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });

/** ISO → valore di un `datetime-local` (ora locale del browser). */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const fromLocalInput = (value: string): string => new Date(value).toISOString();

function ItemModal({ item, onClose }: { item: NewspaperItem | null; onClose: () => void }): React.ReactElement {
  const create = useCreateNewspaperItem();
  const update = useUpdateNewspaperItem();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const [text, setText] = useState(item?.text ?? '');
  const [startsAt, setStartsAt] = useState(toLocalInput(item?.startsAt ?? new Date().toISOString()));
  const [hasEnd, setHasEnd] = useState(item ? item.endsAt !== null : true);
  const [endsAt, setEndsAt] = useState(toLocalInput(item?.endsAt ?? null));
  const [errors, setErrors] = useState<{ text?: string; startsAt?: string; endsAt?: string }>({});
  const busy = create.isPending || update.isPending;

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!text.trim()) next.text = 'Il testo è obbligatorio';
    if (!startsAt) next.startsAt = 'L\'inizio è obbligatorio';
    if (hasEnd) {
      if (!endsAt) next.endsAt = 'Indica la fine o togli la scadenza';
      else if (startsAt && new Date(endsAt) <= new Date(startsAt)) next.endsAt = 'La fine deve essere dopo l\'inizio';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async (): Promise<void> => {
    if (!validate()) return;
    const input = { text: text.trim(), startsAt: fromLocalInput(startsAt), endsAt: hasEnd ? fromLocalInput(endsAt) : null };
    try {
      if (item) await update.mutateAsync({ id: item._id, patch: input });
      else await create.mutateAsync(input);
      addNotification({ type: 'success', message: item ? 'Notizia aggiornata' : 'Notizia creata' });
      onClose();
    } catch (err) {
      addNotification({ type: 'error', message: err instanceof Error ? err.message : 'Notizia non salvata' });
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="medium"
      title={item ? 'Modifica notizia' : 'Nuova notizia'}
      footer={(
        <>
          <button type="button" className={styles.button} onClick={onClose}>Annulla</button>
          <button type="button" className={styles.primary} disabled={busy} onClick={save}>Salva</button>
        </>
      )}
    >
      <div className={styles.form}>
        <label className={styles.field}>
          Testo
          <textarea rows={5} maxLength={NEWSPAPER_TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
          <span className={styles.counter}>{text.length}/{NEWSPAPER_TEXT_MAX}</span>
          {errors.text && <span className={styles.error}>{errors.text}</span>}
        </label>
        <div className={styles.row}>
          <label className={styles.field}>
            Inizio
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            {errors.startsAt && <span className={styles.error}>{errors.startsAt}</span>}
          </label>
          <label className={styles.field}>
            Fine
            <input type="datetime-local" value={endsAt} disabled={!hasEnd} onChange={(e) => setEndsAt(e.target.value)} />
            {errors.endsAt && <span className={styles.error}>{errors.endsAt}</span>}
          </label>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={hasEnd} onChange={(e) => setHasEnd(e.target.checked)} />
          La notizia scade
        </label>
        {!hasEnd && <p className={styles.hint}>Senza fine la notizia resta visibile finché non la elimini o non imposti una scadenza.</p>}
        <p className={styles.hint}>Solo testo semplice. Date e ore sono quelle reali, nel fuso del tuo browser.</p>
      </div>
    </Modal>
  );
}

export default function NewspaperPage(): React.ReactElement {
  const [tab, setTab] = useState<NewspaperStatus | 'all'>('active');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<NewspaperItem | 'new' | null>(null);
  const { data, isLoading, error } = useNewspaper({ page, ...(tab !== 'all' ? { status: tab } : {}) });
  const remove = useDeleteNewspaperItem();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const { confirm, ConfirmDialogComponent } = useConfirm();

  const handleDelete = async (item: NewspaperItem): Promise<void> => {
    const ok = await confirm({ title: 'Eliminare la notizia?', message: `«${item.text.length > 90 ? `${item.text.slice(0, 90)}…` : item.text}» sparisce dal giornale e non si può recuperare.`, type: 'danger', confirmLabel: 'Elimina' });
    if (!ok) return;
    try {
      await remove.mutateAsync(item._id);
      addNotification({ type: 'success', message: 'Notizia eliminata' });
    } catch (err) {
      addNotification({ type: 'error', message: err instanceof Error ? err.message : 'Eliminazione non riuscita' });
    }
  };

  return (
    <ManagementLayout>
      <Head>
        <title>Giornale · Ten Penny Novels</title>
      </Head>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1>Giornale</h1>
          <button type="button" className={styles.primary} onClick={() => setEditing('new')}>Nuova notizia</button>
        </header>
        <p className={styles.hint}>
          Le notizie attive compaiono nella sidebar del gioco (le 6 più recenti) e i bot le conoscono. Le date sono reali.
        </p>

        <div className={styles.tabs} role="tablist">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? styles.tabActive : styles.tab}
              onClick={() => { setTab(key); setPage(1); }}
            >
              {label}
            </button>
          ))}
        </div>

        {isLoading && <LoadingSpinner />}
        {error && <p>{error instanceof Error ? error.message : 'Errore'}</p>}
        {data && (
          <>
            <table className={styles.table}>
              <thead>
                <tr><th>Testo</th><th>Inizio</th><th>Fine</th><th>Stato</th><th>Ultima modifica</th><th /></tr>
              </thead>
              <tbody>
                {data.list.map((item) => (
                  <tr key={item._id}>
                    <td className={styles.text}>{item.text}</td>
                    <td>{formatDate(item.startsAt)}</td>
                    <td>{item.endsAt ? formatDate(item.endsAt) : 'Nessuna'}</td>
                    <td><span className={`${styles.badge} ${styles[item.status]}`}>{STATUS_LABELS[item.status]}</span></td>
                    <td>{item.lastModifiedBy ?? '—'}</td>
                    <td>
                      <div className={styles.actions}>
                        <button type="button" className={styles.button} onClick={() => setEditing(item)}>Modifica</button>
                        <button type="button" className={styles.danger} disabled={remove.isPending} onClick={() => handleDelete(item)}>Elimina</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.list.length === 0 && <p>Nessuna notizia.</p>}
            <div className={styles.pager}>
              <button type="button" className={styles.button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Precedenti</button>
              <span>Pagina {data.pagination.currentPage} di {data.pagination.totalPages}</span>
              <button type="button" className={styles.button} disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>Successive</button>
            </div>
          </>
        )}
        {editing && <ItemModal key={editing === 'new' ? 'new' : editing._id} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        {ConfirmDialogComponent}
      </div>
    </ManagementLayout>
  );
}
