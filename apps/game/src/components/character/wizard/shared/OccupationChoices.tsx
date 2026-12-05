'use client';

import { assignSlots, isChoiceSlot, slotLabel, type OccupationSlot } from '@/lib/utils/occupationSlots';
import { useWizardStore } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/OccupationChoices.module.scss';

import { WarningIcon } from '../WarningIcon';

interface OccupationChoicesProps {
  slots: OccupationSlot[];
  error?: string;
}

/**
 * Un menu per ogni requisito a scelta della professione. Un'abilità già usata da
 * un altro requisito non è selezionabile.
 */
export function OccupationChoices({ slots, error }: OccupationChoicesProps): JSX.Element {
  const choices = useWizardStore((s) => s.occupation.selectedAlternativeSkills);
  const setSlotChoice = useWizardStore((s) => s.setSlotChoice);
  const assigned = assignSlots(slots, choices || {});

  return (
    <div className={styles.choices}>
      <p className={styles.note}>
        L&apos;abilità scelta è portata al minimo richiesto e conta come abilità di professione.
        <WarningIcon message={error} />
      </p>
      {slots.map((slot, slotIndex) => {
        if (!isChoiceSlot(slot)) return null;
        const current = assigned[slotIndex];
        return (
          <label key={slotIndex} className={styles.choice}>
            <span className={styles.label}>{slotLabel(slot)}</span>
            <select
              className={styles.select}
              value={current?.skillId ?? ''}
              onChange={(e) => setSlotChoice(slotIndex, e.target.value)}
            >
              <option value="">— scegli —</option>
              {slot.options.map((option) => (
                <option
                  key={option.skillId}
                  value={option.skillId}
                  disabled={assigned.some((a, i) => i !== slotIndex && a?.skillId === option.skillId)}
                >
                  {option.name}
                </option>
              ))}
            </select>
            {current?.isPlaceholder && (
              <span className={styles.hint}>
                Aggiungi qui sotto una specializzazione di «{current.name}» e selezionala come principale.
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
