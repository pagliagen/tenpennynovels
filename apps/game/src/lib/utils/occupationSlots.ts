/**
 * Slot delle abilità richieste di un'esperienza pregressa.
 * Speculare a services/unified-backend/src/features/occupazioni/utils/occupationSlots.ts,
 * che resta l'autorità (qui le opzioni arrivano già risolte dal backend).
 */

export type SkillGroup = 'accademiche' | 'arti_mestieri';

export interface SlotOption {
  skillId: string;
  name: string;
  isPlaceholder?: boolean;
}

export interface OccupationSlot<O extends SlotOption = SlotOption> {
  group?: SkillGroup;
  options: O[];
}

const GROUP_LABELS: Record<SkillGroup, string> = {
  accademiche: "Un'abilità accademica a scelta",
  arti_mestieri: "Un'abilità di arti e mestieri a scelta",
};

export function isChoiceSlot(slot: OccupationSlot): boolean {
  return Boolean(slot.group) || slot.options.length > 1;
}

export function slotLabel(slot: OccupationSlot): string {
  if (slot.group) return GROUP_LABELS[slot.group];
  return slot.options.map((o) => o.name).join(' / ');
}

/**
 * L'abilità che occupa ogni slot (null = scelta mancante o non valida). Le fisse
 * prenotano per prime: la stessa abilità non può occupare due slot.
 */
export function assignSlots<O extends SlotOption>(
  slots: OccupationSlot<O>[],
  choices: Record<string, string>
): Array<O | null> {
  const assigned: Array<O | null> = slots.map(() => null);
  const taken = new Set<string>();

  slots.forEach((slot, i) => {
    const only = slot.options[0];
    if (!isChoiceSlot(slot) && only) {
      assigned[i] = only;
      taken.add(only.skillId);
    }
  });

  slots.forEach((slot, i) => {
    if (!isChoiceSlot(slot)) return;
    const option = slot.options.find((o) => o.skillId === choices[String(i)]);
    if (option && !taken.has(option.skillId)) {
      assigned[i] = option;
      taken.add(option.skillId);
    }
  });

  return assigned;
}
