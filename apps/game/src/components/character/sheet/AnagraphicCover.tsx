/** Il foglio anagrafico appoggiato sopra il fascicolo */
'use client';

import classNames from 'classnames';

import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Anagraphic.module.scss';

import { PencilIcon } from './icons';
import { displayName } from './pages/ui';

interface AnagraphicCoverProps {
  character: CharacterSheetData['character'];
  shown: boolean;
  canEditImages: boolean;
  onEditAvatar: () => void;
  /** Solo master */
  onEdit?: () => void;
  onClose: () => void;
}

function formatDate(value?: string): string {
  return value ? new Date(value).toLocaleDateString('it-IT') : '—';
}

export function AnagraphicCover({ character, shown, canEditImages, onEditAvatar, onEdit, onClose }: AnagraphicCoverProps): JSX.Element {
  const fullName = displayName(character);
  const approved = character.playerStatus === 'approved';
  const fields: Array<[string, string | number | undefined]> = [
    ['Nome', fullName],
    ['Età apparente', character.apparentAge],
    ['Occupazione', character.currentOccupation || character.occupation?.name],
    ['Altezza', character.height],
    ['Peso', character.weight],
    ['Occhi', character.eyeColor],
    ['Capelli', character.hairColor]
  ];

  return (
    <div className={classNames(styles.layer, shown && styles.shown)} aria-hidden={!shown}>
      <div className={styles.paper}>
        <img
          className={styles.seal}
          src={`/images/character-sheet/${approved ? 'seal-approved' : 'seal-not-approved'}.png`}
          alt={approved ? 'Timbro di approvazione' : 'Personaggio non ancora approvato'}
        />

        <div className={styles.mini}>
          <img src={character.avatar || '/images/sidebar/miniavatar_default.png'} alt="" />
          {canEditImages && (
            <button type="button" className={styles.photoEdit} onClick={onEditAvatar} aria-label="Modifica avatar" title="Modifica avatar">
              <PencilIcon />
            </button>
          )}
        </div>

        {onEdit && (
          <button type="button" className={styles.edit} onClick={onEdit} aria-label="Modifica anagrafica" title="Modifica anagrafica">
            <PencilIcon />
          </button>
        )}

        <button type="button" className={styles.close} onClick={onClose} aria-label="Chiudi anagrafica">×</button>

        <dl className={styles.fields}>
          {fields.map(([label, value]) => (
            <div key={label} className={styles.field}>
              <dt>{label}:</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>

        <div className={styles.marksTitle}>Segni particolari:</div>
        <div className={styles.marks}>{character.visibleMarks || 'Nessuno'}</div>

        <small className={styles.registry}>
          Iscrizione {formatDate(character.createdAt)} · Ultimo login {formatDate(character.lastActive)}
        </small>
      </div>
    </div>
  );
}
