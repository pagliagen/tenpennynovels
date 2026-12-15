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

const GROUP_CHOICE_LABELS: Record<SkillGroup, { one: string; many: string }> = {
  accademiche: { one: 'abilità accademica', many: 'abilità accademiche' },
  arti_mestieri: { one: 'abilità di arti e mestieri', many: 'abilità di arti e mestieri' },
};

const NUMBER_WORDS = ["un'", 'due ', 'tre ', 'quattro '];

/**
 * Requisiti in forma leggibile: le abilità fisse e una frase per ogni scelta.
 * Gli slot con le stesse opzioni sono contati insieme.
 */
export function describeSlots(slots: OccupationSlot[]): { fixed: string[]; choices: string[] } {
  const fixed: string[] = [];
  const grouped = new Map<string, { slot: OccupationSlot; count: number }>();

  for (const slot of slots) {
    if (!isChoiceSlot(slot)) {
      if (slot.options[0]) fixed.push(slot.options[0].name);
      continue;
    }
    const key = slot.group ?? slot.options.map((o) => o.skillId).sort((a, b) => a.localeCompare(b)).join('|');
    const entry = grouped.get(key);
    if (entry) entry.count += 1;
    else grouped.set(key, { slot, count: 1 });
  }

  const choices = [...grouped.values()].map(({ slot, count }) => {
    const number = NUMBER_WORDS[count - 1] ?? `${count} `;
    if (slot.group) {
      const label = GROUP_CHOICE_LABELS[slot.group];
      return `${number}${count === 1 ? label.one : label.many} a scelta`;
    }
    const names = slot.options.map((o) => o.name).join(', '); 
    return `${number}abilità a scelta fra: ${names}`;
  });

  return { fixed, choices };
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
