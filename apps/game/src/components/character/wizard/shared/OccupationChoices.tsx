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

/** Cosa chiede il menu ancora vuoto, quando le opzioni sono tutte della stessa categoria */
const PROMPT_BY_CATEGORY: Record<string, string> = {
  artistic: 'Arte',
  knowledge: 'Abilità accademica',
  social: 'Abilità sociale',
};

/**
 * Riga compatta con un menu per ogni requisito a scelta della professione.
 * Un'abilità già usata da un altro requisito non compare. Ogni opzione dichiara
 * quanti punti del pool Professione costa: la scelta porta l'abilità al minimo
 * richiesto e il costo viene detratto subito, quindi opzioni diverse non
 * valgono lo stesso.
 */
export function OccupationChoices({ slots, error }: OccupationChoicesProps): JSX.Element {
  const choices = useWizardStore((s) => s.occupation.selectedAlternativeSkills);
  const setSlotChoice = useWizardStore((s) => s.setSlotChoice);
  const stats = useWizardStore((s) => s.stats);
  const requiredMinimum = useWizardStore((s) => s.creationConfig?.occupation?.requiredSkillMinimum ?? 30);
  const { data: apiSkills } = useSkills();
  const assigned = assignSlots(slots, choices || {});

  const choiceCount = slots.filter(isChoiceSlot).length;
  const chosenCount = slots.filter((slot, i) => isChoiceSlot(slot) && assigned[i]).length;

  const promptFor = (slot: OccupationSlot, number: number): string => {
    const categories = new Set(slot.options.map((o) => apiSkills?.find((s) => s.id === o.skillId)?.category));
    const [category] = categories;
    return (categories.size === 1 && category && PROMPT_BY_CATEGORY[category]) || `Scelta ${number}`;
  };

  /** Punti di professione che l'opzione costa (null finché le abilità non sono caricate) */
  const costOf = (skillId: string): number | null => {
    const def = apiSkills?.find((s) => s.id === skillId);
    if (!def) return null;
    return requiredBonusCost(resolveSkillBaseValue(def.baseFormula, def.baseValue, stats), requiredMinimum);
  };

  let number = 0;

  return (
    <div className={styles.choices}>
      <span title={`L'abilità scelta è portata a ${requiredMinimum}: tra parentesi il costo di ogni opzione`}>
        Requisiti a scelta · {chosenCount}/{choiceCount}
      </span>
      {slots.map((slot, slotIndex) => {
        if (!isChoiceSlot(slot)) return null;
        number += 1;
        const current = assigned[slotIndex];
        const available = slot.options.filter(
          (option) => !assigned.some((a, i) => i !== slotIndex && a?.skillId === option.skillId)
        );
        return (
          <select
            key={slotIndex}
            className={styles.select}
            value={current?.skillId ?? ''}
            onChange={(e) => setSlotChoice(slotIndex, e.target.value)}
            aria-label={slotLabel(slot)}
            title={slotLabel(slot)}
          >
            <option value="">{promptFor(slot, number)}</option>
            {available.map((option) => {
              const cost = costOf(option.skillId);
              return (
                <option key={option.skillId} value={option.skillId}>
                  {option.name}
                  {cost !== null ? ` (${cost > 0 ? `+${cost} punti` : 'gratis'})` : ''}
                </option>
              );
            })}
          </select>
        );
      })}
      {assigned.map(
        (choice, i) =>
          choice?.isPlaceholder && (
            <span key={i} className={styles.hint}>
              Aggiungi nel registro una specializzazione di «{choice.name}»: la prima diventa la principale.
            </span>
          )
      )}
      {error && (
        <p role="alert" className={styles.errorText}>
          {error}
        </p>
      )}
    </div>
  );
}
