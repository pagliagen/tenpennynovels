/** Note master del mockup: due elenchi (note e danni), un riquadro per voce, form a tutta pagina */
'use client';

import { useState, type FormEvent } from 'react';

import {
  useDeleteMasterNote,
  useMasterNotes,
  useSaveMasterNote,
  type DamageType,
  type MasterNote
} from '@/hooks/useCharacterMasterNotes';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { Button, ConfirmButton, Empty, ErrorNote, formatDay } from './ui';

type Category = MasterNote['category'];
type Editing = { category: Category; note?: MasterNote };

const DAMAGE_LABELS: Record<DamageType, string> = { physical: 'Fisico', mental: 'Mentale' };

interface NotesPageProps {
  characterId: string;
  canWrite: boolean;
}

export function NotesPage({ characterId, canWrite }: NotesPageProps): JSX.Element {
  const [editing, setEditing] = useState<Editing | null>(null);

  if (editing) {
    return <NoteForm characterId={characterId} {...editing} onDone={() => setEditing(null)} />;
  }

  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Note</h1>
      <Section characterId={characterId} canWrite={canWrite} category="general" onEdit={setEditing} />
      <Section characterId={characterId} canWrite={canWrite} category="damage" onEdit={setEditing} />
    </div>
  );
}

function Section({ characterId, canWrite, category, onEdit }: NotesPageProps & {
  category: Category;
  onEdit: (editing: Editing) => void;
}): JSX.Element {
  const { data, isLoading, error } = useMasterNotes(characterId, category);
  const remove = useDeleteMasterNote(characterId);
  const damage = category === 'damage';

  return (
    <section>
      <div className={styles.toolbar}>
        <h2>{damage ? 'Danni' : 'Note scritte dal master'}</h2>
        {canWrite && <Button quiet onClick={() => onEdit({ category })}>{damage ? '+ Registra danno' : '+ Aggiungi nota'}</Button>}
      </div>
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error ?? remove.error} />
      {data && data.notes.length === 0 && <p className={styles.meta}>{damage ? 'Nessun danno registrato.' : 'Nessuna nota.'}</p>}
      {data?.notes.map((note) => (
        <article key={note._id} className={styles.record}>
          <h3>{damage ? (note.damageType ? DAMAGE_LABELS[note.damageType] : 'Danno') : note.title || 'Annotazione'}</h3>
          {!damage && <div className={styles.recordMeta}>{formatDay(note.noteDate ?? note.createdAt)} · {note.authorName}</div>}
          {canWrite && <div className={styles.recordMeta}>{note.isPublic ? 'Pubblica' : 'Riservata'}</div>}
          <p>{note.content}</p>
          {canWrite && (
            <div className={styles.itemActions}>
              <Button quiet onClick={() => onEdit({ category, note })}>Modifica</Button>
              <ConfirmButton danger label={damage ? 'Rimuovi' : 'Elimina'} disabled={remove.isPending} onConfirm={() => remove.mutate(note._id)} />
            </div>
          )}
        </article>
      ))}
    </section>
  );
}

function NoteForm({ characterId, category, note, onDone }: Editing & { characterId: string; onDone: () => void }): JSX.Element {
  const save = useSaveMasterNote(characterId);
  const [title, setTitle] = useState(note?.title ?? '');
  const [noteDate, setNoteDate] = useState((note?.noteDate ?? note?.createdAt ?? new Date().toISOString()).slice(0, 10));
  const [damageType, setDamageType] = useState<DamageType>(note?.damageType ?? 'physical');
  const [content, setContent] = useState(note?.content ?? '');
  const [isPublic, setPublic] = useState(note?.isPublic ?? false);
  const damage = category === 'damage';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const input = damage
      ? { category: 'damage' as const, damageType, content, isPublic }
      : { category: 'general' as const, title, noteDate, content, isPublic };
    save.mutate({ noteId: note?._id, input }, { onSuccess: onDone });
  };

  return (
    <form className={styles.page} onSubmit={submit}>
      <h2 className={styles.formTitle}>{damage ? (note ? 'Modifica danno' : 'Registra danno') : note ? 'Modifica nota' : 'Nuova nota'}</h2>
      {damage ? (
        <label className={styles.field}>
          <span>Tipo di danno</span>
          <select value={damageType} onChange={(e) => setDamageType(e.target.value as DamageType)} autoFocus>
            {Object.entries(DAMAGE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <label className={styles.field}>
            <span>Titolo</span>
            <input value={title} maxLength={120} required autoFocus onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Data</span>
            <input type="date" className={styles.short} value={noteDate} required onChange={(e) => setNoteDate(e.target.value)} />
          </label>
        </>
      )}
      <label className={styles.field}>
        <span>{damage ? 'Descrizione' : 'Testo'}</span>
        <textarea value={content} maxLength={10000} rows={6} required onChange={(e) => setContent(e.target.value)} />
      </label>
      <label className={styles.check}>
        <input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} />
        <span>Pubblica: la vedono tutti. Altrimenti solo il proprietario della scheda e i master.</span>
      </label>
      <ErrorNote error={save.error} />
      <div className={styles.formActions}>
        <Button quiet onClick={onDone}>Annulla</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Salvataggio…' : 'Salva'}</Button>
      </div>
    </form>
  );
}
