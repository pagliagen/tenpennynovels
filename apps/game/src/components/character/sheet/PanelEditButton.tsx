/** "Modifica" nell'angolo del pannello: compare passandoci sopra */
'use client';

import styles from '@/styles/components/character/sheet/CharacterSheet.module.scss';

import { PencilIcon } from './icons';

export function PanelEditButton({ label, onClick }: { label: string; onClick: () => void }): JSX.Element {
  return (
    <button type="button" className={styles.inlineEdit} onClick={onClick} aria-label={label}>
      <PencilIcon /> Modifica
    </button>
  );
}
