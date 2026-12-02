'use client';

import { useState, type FormEvent } from 'react';

import { useCreateMasterNote, useMasterNotes } from '@/hooks/useCharacterMasterNotes';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { Button, Empty, ErrorNote, formatDay } from './ui';

interface NotesPageProps {
  characterId: string;
  canWrite: boolean;
}

export function NotesPage({ characterId, canWrite }: NotesPageProps): JSX.Element {
  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Note master</h1>
      <Section characterId={characterId} canWrite={canWrite} category="general" title="Note scritte dal master" />
      <Section characterId={characterId} canWrite={canWrite} category="damage" title="Danni" />
    </div>
  );
}

function Section({ characterId, canWrite, category, title }: NotesPageProps & { category: 'general' | 'damage'; title: string }): JSX.Element {
  const { data, isLoading, error } = useMasterNotes(characterId, category);
  const create = useCreateMasterNote(characterId);
  const [draft, setDraft] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft?.trim()) return;
    create.mutate({ content: draft.trim(), category }, { onSuccess: () => setDraft(null) });
  };

  return (
    <section>
      <h2 className={styles.subtitle}>{title}</h2>
      {canWrite && draft === null && (
        <div className={styles.row}>
          <Button quiet onClick={() => setDraft('')}>+ Nuova nota</Button>
        </div>
      )}
      {draft !== null && (
        <form onSubmit={submit}>
          <label className={styles.field}>
            <span>Testo</span>
            <textarea value={draft} maxLength={10000} rows={5} required onChange={(e) => setDraft(e.target.value)} autoFocus />
          </label>
          <ErrorNote error={create.error} />
          <div className={styles.row}>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Salvataggio…' : 'Salva'}</Button>
            <Button quiet onClick={() => setDraft(null)}>Annulla</Button>
          </div>
        </form>
      )}
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error} />
      {data && data.notes.length === 0 && <Empty>Nessuna nota.</Empty>}
      {data?.notes.map((note) => (
        <article key={note._id} className={styles.card}>
          <p className={styles.meta}>{note.authorName} · {formatDay(note.createdAt)}</p>
          <p className={styles.cardText}>{note.content}</p>
        </article>
      ))}
    </section>
  );
}
