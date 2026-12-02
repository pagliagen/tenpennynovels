'use client';

import classNames from 'classnames';
import { useState, type FormEvent, type ReactNode } from 'react';

import {
  useCreateEncounter,
  useDeleteEncounter,
  useEncounters,
  useUpdateEncounter,
  type EncounterNote
} from '@/hooks/useCharacterDiary';
import { usePublicCharacterList } from '@/hooks/useCharacterInventoryActions';
import styles from '@/styles/components/character/sheet/Pages.module.scss';
import { useWindowManagerStore } from '@/store/windowManagerStore';

import { Button, ConfirmButton, displayName, Empty, ErrorNote } from './ui';

export function Encounters({ header, characterId, canWrite }: { header: ReactNode; characterId: string; canWrite: boolean }): JSX.Element {
  const { data, isLoading, error } = useEncounters(characterId);
  const remove = useDeleteEncounter(characterId);
  const openWindow = useWindowManagerStore((s) => s.openWindow);
  const [editing, setEditing] = useState<EncounterNote | 'new' | null>(null);

  if (editing) {
    return <EncounterForm characterId={characterId} note={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />;
  }

  return (
    <>
      {header}
      <div className={styles.toolbar}>
        <h2>Personaggi incontrati</h2>
        {canWrite && <Button quiet onClick={() => setEditing('new')}>+ Aggiungi personaggio</Button>}
      </div>
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error ?? remove.error} />
      {data && data.encounters.length === 0 && <p className={styles.meta}>Nessun personaggio annotato.</p>}
      {data?.encounters.map((note) => (
        <article key={note._id} className={classNames(styles.record, styles.withPortrait)}>
          <img className={styles.portrait} src={note.targetAvatar || '/images/sidebar/miniavatar_default.png'} alt="" />
          <div>
            <h3>
              {note.targetCharacterId ? (
                <button
                  type="button"
                  className={styles.linkInline}
                  onClick={() => openWindow('characterSheet', { characterId: note.targetCharacterId!, characterName: note.targetName })}
                >
                  {note.targetName}
                </button>
              ) : note.targetName}
            </h3>
            <p>{note.notes}</p>
            {canWrite && (
              <div className={styles.itemActions}>
                <Button quiet onClick={() => setEditing(note)}>Modifica</Button>
                <ConfirmButton danger label="Rimuovi" onConfirm={() => remove.mutate(note._id)} />
              </div>
            )}
          </div>
        </article>
      ))}
    </>
  );
}

function EncounterForm({ characterId, note, onDone }: { characterId: string; note?: EncounterNote; onDone: () => void }): JSX.Element {
  const create = useCreateEncounter(characterId);
  const update = useUpdateEncounter(characterId);
  const { data } = usePublicCharacterList();
  const [targetId, setTargetId] = useState('');
  const [freeName, setFreeName] = useState('');
  const [text, setText] = useState(note?.notes ?? '');
  const candidates = (data?.characters ?? []).filter((c) => c.id !== characterId && c.status === 'approved');
  const target = candidates.find((c) => c.id === targetId);
  const targetName = target ? displayName(target) : freeName.trim();
  const pending = create.isPending || update.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    const done = { onSuccess: onDone };
    if (note) update.mutate({ encounterId: note._id, notes: text.trim() }, done);
    else if (targetName) create.mutate({ targetCharacterId: target?.id, targetName, notes: text.trim() }, done);
  };

  return (
    <form onSubmit={submit}>
      <h2 className={styles.formTitle}>{note ? 'Modifica informazioni' : 'Nuovo personaggio'}</h2>
      {note ? (
        <p className={styles.meta}>{note.targetName}</p>
      ) : (
        <>
          <label className={styles.field}>
            <span>Personaggio</span>
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Non in elenco (scrivi il nome)</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{displayName(c)}</option>
              ))}
            </select>
          </label>
          {!targetId && (
            <label className={styles.field}>
              <span>Nome</span>
              <input value={freeName} maxLength={150} required onChange={(e) => setFreeName(e.target.value)} />
            </label>
          )}
        </>
      )}
      <label className={styles.field}>
        <span>Informazioni e legame</span>
        <textarea value={text} maxLength={10000} rows={6} required onChange={(e) => setText(e.target.value)} />
      </label>
      <ErrorNote error={create.error ?? update.error} />
      <div className={styles.formActions}>
        <Button quiet onClick={onDone}>Annulla</Button>
        <Button type="submit" disabled={pending}>{pending ? 'Salvataggio…' : 'Salva'}</Button>
      </div>
    </form>
  );
}
