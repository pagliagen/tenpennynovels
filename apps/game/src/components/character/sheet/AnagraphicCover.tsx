/** Il foglio anagrafico appoggiato sopra il fascicolo */
'use client';

import classNames from 'classnames';

import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Anagraphic.module.scss';

import { PencilIcon } from './icons';

interface AnagraphicCoverProps {
  character: CharacterSheetData['character'];
  shown: boolean;
  canEditImages: boolean;
  onEditImages: () => void;
  /** Solo master */
  onEdit?: () => void;
  onClose: () => void;
}

function formatDate(value?: string): string {
  return value ? new Date(value).toLocaleDateString('it-IT') : '—';
}

export function AnagraphicCover({ character, shown, canEditImages, onEditImages, onEdit, onClose }: AnagraphicCoverProps): JSX.Element {
  const fullName = [character.firstName, character.surname].filter(Boolean).join(' ') || character.name;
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
        {character.playerStatus === 'approved' && (
          <img className={styles.seal} src="/images/character-sheet/seal-approved.png" alt="Timbro di approvazione" />
        )}

        <div className={styles.mini}>
          <img src={character.avatar || '/images/sidebar/miniavatar_default.png'} alt="" />
          {canEditImages && (
            <button type="button" className={styles.photoEdit} onClick={onEditImages} aria-label="Modifica immagine" title="Modifica immagine">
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
