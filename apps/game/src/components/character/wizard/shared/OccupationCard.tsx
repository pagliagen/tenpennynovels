'use client';

import { Occupation } from '@/lib/api/characterCreation';
import styles from '@/styles/components/character/wizard/OccupationCard.module.scss';

import { describeSlots } from '@/lib/utils/occupationSlots';

import { getOccupationImage } from './OccupationIconMap';
import { RichDescription } from '@/components/shared/RichDescription';

interface OccupationCardProps {
  occupation: Occupation;
  isSelected: boolean;
  onSelect: () => void;
}

export function OccupationCard({ occupation, isSelected, onSelect }: OccupationCardProps): JSX.Element {
  const imageSrc = getOccupationImage(occupation.image);
  const { fixed, choices } = describeSlots(occupation.requiredSkillSlots || []);
  const requirements = [fixed.join(', '), ...choices].filter(Boolean); 
  const bonusSkillInfo = occupation.bonusSkills
    .map((s) => `${s.name} (+${s.bonusValue})`)
    .join(', ');

  return (
    <button
      type="button"
      className={`${styles.card} ${isSelected ? styles.cardSelected : ''}`}
      onClick={onSelect}
    >
      <header className={styles.header}>
        <img
          src={imageSrc}
          alt={occupation.name}
          width={32}
          height={32}
          className={styles.icon}
        />
        <h3 className={styles.title}>{occupation.name.toUpperCase()}</h3>
      </header>

      <div className={styles.body}>
        <RichDescription className={styles.description} text={occupation.description} html={occupation.descriptionHtml} />
      </div>

      <footer className={styles.footer}>
        <div className={styles.infoSection}>
          <div className={styles.infoLabel}>Contatti:</div>
          <div className={styles.infoValue}>{occupation.contacts || '—'}</div>
        </div>
        <div className={styles.infoSection}>
          <div className={styles.infoLabel}>Requisiti:</div>
          <div className={styles.infoValue}>
            {(requirements.length > 0 ? requirements : ['—']).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        </div>
        <div className={styles.infoSection}>
          <div className={styles.infoLabel}>Guadagni:</div>
          <div className={styles.infoValue}>{occupation.earnings || '—'}</div>
        </div>
        <div className={styles.infoSection}>
          <div className={styles.infoLabel}>Bonus:</div>
          <div className={styles.infoValue}>{bonusSkillInfo || '—'}</div>
        </div>
      </footer>
    </button>
  );
}
