'use client';

import { useSkills } from '@/hooks/useCharacterCreation';
import { assignSlots, isChoiceSlot, slotLabel, type OccupationSlot } from '@/lib/utils/occupationSlots';
import { requiredBonusCost } from '@/lib/utils/skillInput';
import { resolveSkillBaseValue, useWizardStore } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/OccupationChoices.module.scss';

interface OccupationChoicesProps {
  slots: OccupationSlot[];
  error?: string;
}

/**
 * Un menu per ogni requisito a scelta della professione. Un'abilità già usata da
 * un altro requisito non è selezionabile. Ogni opzione dichiara quanti punti del
 * pool Professione costa: la scelta porta l'abilità al minimo richiesto e il
 * costo viene detratto subito, quindi opzioni diverse non valgono lo stesso.
 */
export function OccupationChoices({ slots, error }: OccupationChoicesProps): JSX.Element {
  const choices = useWizardStore((s) => s.occupation.selectedAlternativeSkills);
  const setSlotChoice = useWizardStore((s) => s.setSlotChoice);
  const stats = useWizardStore((s) => s.stats);
  const requiredMinimum = useWizardStore((s) => s.creationConfig?.occupation?.requiredSkillMinimum ?? 30);
  const { data: apiSkills } = useSkills();
  const assigned = assignSlots(slots, choices || {});

  /** Punti di professione che l'opzione costa (null finché le abilità non sono caricate) */
  const costOf = (skillId: string): number | null => {
    const def = apiSkills?.find((s) => s.id === skillId);
    if (!def) return null;
    return requiredBonusCost(resolveSkillBaseValue(def.baseFormula, def.baseValue, stats), requiredMinimum);
  };

  return (
    <div className={styles.choices}>
      <p className={styles.note}>
        L&apos;abilità scelta è portata a {requiredMinimum} e conta come abilità di professione. I punti per arrivarci
        sono già detratti dal pool Professione: tra parentesi il costo di ogni opzione.
      </p>
      {error && (
        <p role="alert" className={styles.errorText}>
          {error}
        </p>
      )}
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
              {slot.options.map((option) => {
                const cost = costOf(option.skillId);
                return (
                  <option
                    key={option.skillId}
                    value={option.skillId}
                    disabled={assigned.some((a, i) => i !== slotIndex && a?.skillId === option.skillId)}
                  >
                    {option.name}
                    {cost !== null ? ` (${cost > 0 ? `+${cost} punti` : 'gratis'})` : ''}
                  </option>
                );
              })}
            </select>
            {current?.isPlaceholder && (
              <span className={styles.hint}>
                Aggiungi qui sotto una specializzazione di «{current.name}»: la prima diventa la principale.
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
