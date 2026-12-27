/**
 * Edit Avatar/Audio Form
 *
 * Contenuto del popup di modifica della scheda (owner/master). Mostra un solo
 * campo, quello del comando che l'ha aperto (`target`): avatar (miniatura:
 * anagrafica, chat, presenti), immagine profilo (ritratto grande) o musica
 * (link YouTube riprodotto quando la scheda è in primo piano, solo owner).
 *
 * Le immagini si salvano subito al momento dell'upload (POST
 * /game/characters/:id/avatar?slot=…); il link musica con "Salva".
 *
 * @module components/character/forms/EditAvatarAudioForm
 * @since 2.0.0
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ImageUploader } from '@/components/shared/ImageUploader';
import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import { characterApi } from '@/lib/api/character';
import styles from '@/styles/components/character/CharacterEditForm.module.scss';
import { logger } from '@common/logger';

export type SheetMediaTarget = 'avatar' | 'profileImage' | 'audio';

export const SHEET_MEDIA_TITLES: Record<SheetMediaTarget, string> = {
  avatar: 'Avatar',
  profileImage: 'Immagine profilo',
  audio: 'Musica del personaggio'
};

const IMAGE_HELP = {
  avatar: 'La miniatura: schedina anagrafica, chat e presenti.',
  profileImage: 'Il ritratto grande della scheda. Formato 340×455, meglio 680×910.'
} as const;

interface EditAvatarAudioFormProps {
  target: SheetMediaTarget;
  characterId: string;
  character: CharacterSheetData['character'];
  onSuccess: () => void;
  onCancel: () => void;
}

export function EditAvatarAudioForm({
  target,
  characterId,
  character,
  onSuccess,
  onCancel
}: EditAvatarAudioFormProps): JSX.Element {
  const queryClient = useQueryClient();

  const [image, setImage] = useState((target !== 'audio' && character[target]) || '');
  const [audioTheme, setAudioTheme] = useState(character.audioTheme || '');

  // L'upload ha già salvato l'immagine lato server: qui si aggiorna l'anteprima
  // e si rilegge la scheda.
  const handleUploaded = (url: string) => {
    setImage(url);
    queryClient.invalidateQueries({ queryKey: ['character-sheet', characterId] });
  };

  const updateMutation = useMutation({
    mutationFn: (data: { audioTheme: string }) => characterApi.update(characterId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['character-sheet', characterId] });
      onSuccess();
    },
    onError: (error: any) => {
      logger.error('[EditAvatarAudioForm] Update failed:', { error });
      alert(`Errore durante il salvataggio: ${error.message || 'Riprova'}`);
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({ audioTheme });
  };

  return (
    <form onSubmit={handleSubmit} className={styles.editForm}>
      {target !== 'audio' ? (
        <div className={styles.formGroup}>
          <ImageUploader
            value={image}
            onChange={handleUploaded}
            entityType="characters"
            entityId={characterId}
            slot={target}
            allowRemove={false}
            placeholder="Trascina un'immagine qui oppure clicca per selezionare"
            helpText={IMAGE_HELP[target]}
          />
        </div>
      ) : (
        <div className={styles.formGroup}>
          <label htmlFor="audioTheme" className={styles.label}>
            Link YouTube
          </label>
          <input
            type="url"
            id="audioTheme"
            value={audioTheme}
            onChange={(e) => setAudioTheme(e.target.value)}
            className={styles.input}
            placeholder="https://www.youtube.com/watch?v=…"
            maxLength={500}
          />
        </div>
      )}

      <div className={styles.formActions}>
        <button
          type="button"
          onClick={onCancel}
          className={styles.cancelButton}
          disabled={updateMutation.isPending}
        >
          Chiudi
        </button>
        {target === 'audio' && (
          <button
            type="submit"
            className={styles.submitButton}
            disabled={updateMutation.isPending}
          >
            {updateMutation.isPending ? 'Salvataggio...' : 'Salva'}
          </button>
        )}
      </div>
    </form>
  );
}
