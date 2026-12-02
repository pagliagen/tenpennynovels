'use client';

import classNames from 'classnames';
import { useState, type FormEvent } from 'react';

import {
  useCreateDiaryEntry,
  useDeleteDiaryEntry,
  useDiaryEntries,
  useToggleDiaryFlag,
  useUpdateDiaryEntry,
  type DiaryEntry
} from '@/hooks/useCharacterDiary';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { Button, ConfirmButton, Empty, ErrorNote, formatDay } from './ui';

export function DiaryEntries({ characterId, canWrite }: { characterId: string; canWrite: boolean }): JSX.Element {
  const { data, isLoading, error } = useDiaryEntries(characterId);
  const toggle = useToggleDiaryFlag(characterId);
  const remove = useDeleteDiaryEntry(characterId);
  /** `null` elenco, `'new'` nuova voce, altrimenti la voce in modifica */
  const [editing, setEditing] = useState<DiaryEntry | 'new' | null>(null);

  if (editing) {
    return <EntryForm characterId={characterId} entry={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />;
  }

  return (
    <>
      {canWrite && (
        <div className={styles.row}>
          <Button onClick={() => setEditing('new')}>+ Nuova voce</Button>
        </div>
      )}
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error ?? toggle.error ?? remove.error} />
      {data && data.entries.length === 0 && <Empty>Il diario è ancora bianco.</Empty>}
      {data?.entries.map((entry) => (
        <article key={entry._id} className={styles.card}>
          <header className={styles.cardHead}>
            <h2>{entry.title}</h2>
            <time>{formatDay(entry.entryDate)}</time>
            <button
              type="button"
              role="switch"
              aria-checked={!!entry.flag}
              className={classNames(styles.flag, entry.flag && styles.on)}
              disabled={!canWrite}
              onClick={() => toggle.mutate({ entryId: entry._id, flag: !entry.flag })}
            >
              {entry.flag ? 'ON' : 'OFF'}
            </button>
          </header>
          <p className={styles.cardText}>{entry.content}</p>
          {canWrite && (
            <div className={styles.row}>
              <Button quiet onClick={() => setEditing(entry)}>Modifica</Button>
              <ConfirmButton label="Elimina" onConfirm={() => remove.mutate(entry._id)} />
            </div>
          )}
        </article>
      ))}
    </>
  );
}

function EntryForm({ characterId, entry, onDone }: { characterId: string; entry?: DiaryEntry; onDone: () => void }): JSX.Element {
  const create = useCreateDiaryEntry(characterId);
  const update = useUpdateDiaryEntry(characterId);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [content, setContent] = useState(entry?.content ?? '');
  const [date, setDate] = useState((entry?.entryDate ?? new Date().toISOString()).slice(0, 10));
  const [flag, setFlag] = useState(!!entry?.flag);
  const pending = create.isPending || update.isPending;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const values = { title: title.trim(), content: content.trim(), flag, entryDate: date || undefined };
    // l'errore resta visibile nel form
    const done = { onSuccess: onDone };
    if (entry) update.mutate({ entryId: entry._id, ...values }, done);
    else create.mutate(values, done);
  };

  return (
    <form onSubmit={submit}>
      <label className={styles.field}>
        <span>Titolo</span>
        <input value={title} maxLength={150} required onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>
      <div className={styles.row}>
        <label className={styles.field}>
          <span>Data</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={flag} onChange={(e) => setFlag(e.target.checked)} /> Flag ON
        </label>
      </div>
      <label className={styles.field}>
        <span>Testo</span>
        <textarea value={content} maxLength={10000} rows={9} required onChange={(e) => setContent(e.target.value)} />
      </label>
      <ErrorNote error={create.error ?? update.error} />
      <div className={styles.row}>
        <Button type="submit" disabled={pending}>{pending ? 'Salvataggio…' : 'Salva'}</Button>
        <Button quiet onClick={onDone}>Annulla</Button>
      </div>
    </form>
  );
}
