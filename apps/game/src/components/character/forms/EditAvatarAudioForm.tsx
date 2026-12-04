/**
 * Edit Avatar/Audio Form
 *
 * Modifica scheda accessibile dall'header della finestra (owner/master):
 * avatar (miniatura: anagrafica, chat, presenti), immagine profilo (ritratto
 * grande della scheda) e audioTheme (link YouTube riprodotto quando la scheda
 * è in primo piano). Gli altri campi restano bloccati.
 *
 * Le due immagini si salvano subito al momento dell'upload (POST
 * /game/characters/:id/avatar?slot=…): non serve passare dal bottone "Salva",
 * a differenza del link musica che resta un campo testo esplicito.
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
import { logger } from '@/lib/logger';

interface EditAvatarAudioFormProps {
  characterId: string;
  character: CharacterSheetData['character'];
  /** La musica la carica solo il proprietario */
  canEditMusic: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}

export function EditAvatarAudioForm({
  characterId,
  character,
  canEditMusic,
  onSuccess,
  onCancel
}: EditAvatarAudioFormProps): JSX.Element {
  const queryClient = useQueryClient();

  const [avatar, setAvatar] = useState(character.avatar || '');
  const [profileImage, setProfileImage] = useState(character.profileImage || '');
  const [audioTheme, setAudioTheme] = useState(character.audioTheme || '');

  // L'upload ha già salvato l'immagine lato server: qui si aggiorna l'anteprima
  // e si rilegge la scheda, senza aspettare il salvataggio della musica.
  const handleUploaded = (setImage: (url: string) => void) => (url: string) => {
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
      <div className={styles.formGroup}>
        <label className={styles.label}>
          Avatar
        </label>
        <ImageUploader
          value={avatar}
          onChange={handleUploaded(setAvatar)}
          entityType="characters"
          entityId={characterId}
          slot="avatar"
          allowRemove={false}
          placeholder="Trascina un'immagine qui oppure clicca per selezionare"
          helpText="La miniatura: schedina anagrafica, chat e presenti."
        />
      </div>

      <div className={styles.formGroup}>
        <label className={styles.label}>
          Immagine profilo
        </label>
        <ImageUploader
          value={profileImage}
          onChange={handleUploaded(setProfileImage)}
          entityType="characters"
          entityId={characterId}
          slot="profileImage"
          allowRemove={false}
          placeholder="Trascina un'immagine qui oppure clicca per selezionare"
          helpText="Il ritratto grande della scheda. Formato 340×455, meglio 680×910."
        />
      </div>

      {canEditMusic && (
        <div className={styles.formGroup}>
          <label htmlFor="audioTheme" className={styles.label}>
            Link YouTube musica del personaggio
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
        {canEditMusic && (
          <button
            type="submit"
            className={styles.submitButton}
            disabled={updateMutation.isPending}
          >
            {updateMutation.isPending ? 'Salvataggio...' : 'Salva Link Musica'}
          </button>
        )}
      </div>
    </form>
  );
}
