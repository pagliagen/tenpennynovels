'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import { characterApi } from '@/lib/api/character';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { PanelEditButton } from '../PanelEditButton';

import { Button, Empty, ErrorNote, displayName } from './ui';

const MAX_LENGTH = 5000;

interface BackgroundPageProps {
  character: CharacterSheetData['character'];
  canEdit: boolean;
}

export function BackgroundPage({ character, canEdit }: BackgroundPageProps): JSX.Element {
  const queryClient = useQueryClient();
  const fullName = displayName(character);
  const [draft, setDraft] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (publicDescription: string) => characterApi.update(character._id, { publicDescription }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['character-sheet', character._id] });
      setDraft(null);
    }
  });

  if (draft !== null) {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      save.mutate(draft.trim());
    };
    return (
      <form className={styles.page} onSubmit={submit}>
        <h1 className={styles.title}>{fullName}</h1>
        <label className={styles.field}>
          <span>Background pubblico ({draft.length}/{MAX_LENGTH})</span>
          <textarea value={draft} maxLength={MAX_LENGTH} rows={15} onChange={(e) => setDraft(e.target.value)} autoFocus />
        </label>
        <ErrorNote error={save.error} />
        <div className={styles.row}>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Salvataggio…' : 'Salva'}</Button>
          <Button quiet onClick={() => setDraft(null)}>Annulla</Button>
        </div>
      </form>
    );
  }

  const texts = [character.publicBackground, character.physicalDescription].filter(Boolean);

  return (
    <article className={styles.page}>
      <h1 className={styles.title}>{fullName}</h1>
      {texts.length === 0 && <Empty>Nessuna descrizione pubblica.</Empty>}
      {texts.map((text, index) => (
        <p key={index} className={styles.prose}>{text}</p>
      ))}
      {canEdit && (
        <PanelEditButton label="Modifica BG pubblico" onClick={() => { save.reset(); setDraft(character.publicBackground ?? ''); }} />
      )}
    </article>
  );
}
