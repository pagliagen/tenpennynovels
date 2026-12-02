'use client';

import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

export function BackgroundPage({ character }: { character: CharacterSheetData['character'] }): JSX.Element {
  const fullName = [character.firstName, character.surname].filter(Boolean).join(' ') || character.name;
  const texts = [character.publicBackground, character.physicalDescription].filter(Boolean);

  return (
    <article className={styles.page}>
      <h1 className={styles.title}>{fullName}</h1>
      {texts.length === 0 && <p className={styles.empty}>Nessuna descrizione pubblica.</p>}
      {texts.map((text, index) => (
        <p key={index} className={styles.prose}>{text}</p>
      ))}
    </article>
  );
}
