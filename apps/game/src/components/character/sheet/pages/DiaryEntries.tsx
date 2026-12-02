'use client';

import classNames from 'classnames';
import { useState, type FormEvent, type ReactNode } from 'react';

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

export function DiaryEntries({ header, characterId, canWrite }: { header: ReactNode; characterId: string; canWrite: boolean }): JSX.Element {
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
      {header}
      <div className={styles.toolbar}>
        <h2>Note del personaggio</h2>
        {canWrite && <Button quiet onClick={() => setEditing('new')}>+ Nuova nota</Button>}
      </div>
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error ?? toggle.error ?? remove.error} />
      {data && data.entries.length === 0 && <p className={styles.meta}>Il diario è ancora bianco.</p>}
      {data?.entries.map((entry) => (
        <article key={entry._id} className={styles.record}>
          <h3>{entry.title}</h3>
          <div className={styles.recordMeta}>
            <time>{formatDay(entry.entryDate)}</time>
            <button
              type="button"
              role="switch"
              aria-checked={!!entry.flag}
              aria-label="Flag della nota"
              className={classNames(styles.flag, entry.flag && styles.on)}
              disabled={!canWrite}
              onClick={() => toggle.mutate({ entryId: entry._id, flag: !entry.flag })}
            >
              {entry.flag ? 'ON' : 'OFF'}
            </button>
          </div>
          <p>{entry.content}</p>
          {canWrite && (
            <div className={styles.itemActions}>
              <Button quiet onClick={() => setEditing(entry)}>Modifica</Button>
              <ConfirmButton danger label="Elimina" onConfirm={() => remove.mutate(entry._id)} />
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
      <h2 className={styles.formTitle}>{entry ? 'Modifica nota' : 'Nuova nota'}</h2>
      <label className={styles.field}>
        <span>Titolo</span>
        <input value={title} maxLength={150} required onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>
      <label className={styles.field}>
        <span>Data</span>
        <input type="date" className={styles.short} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>Flag ON/OFF</span>
        <select value={flag ? 'on' : 'off'} onChange={(e) => setFlag(e.target.value === 'on')}>
          <option value="on">ON</option>
          <option value="off">OFF</option>
        </select>
      </label>
      <label className={styles.field}>
        <span>Testo</span>
        <textarea value={content} maxLength={10000} rows={6} required onChange={(e) => setContent(e.target.value)} />
      </label>
      <ErrorNote error={create.error ?? update.error} />
      <div className={styles.formActions}>
        <Button quiet onClick={onDone}>Annulla</Button>
        <Button type="submit" disabled={pending}>{pending ? 'Salvataggio…' : 'Salva'}</Button>
      </div>
    </form>
  );
}
