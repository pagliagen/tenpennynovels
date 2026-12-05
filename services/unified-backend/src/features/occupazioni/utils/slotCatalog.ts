import { Skill } from '@database/models';
import { SKILL_GROUP_CATEGORIES, ResolvedSlot, SlotSkill } from './occupationSlots';

const FIELDS = 'name category baseValue isPlaceholder placeholderType visible lockedForPlayer';

/** Le abilità che possono comparire in uno slot a sottogruppo */
export async function loadGroupSkillCatalog(): Promise<SlotSkill[]> {
  const categories = Object.values(SKILL_GROUP_CATEGORIES).flat();
  return (await Skill.find({ category: { $in: categories } }).select(FIELDS).lean()) as unknown as SlotSkill[];
}

/** Forma degli slot inviata al gioco */
export function toSlotDto(slot: ResolvedSlot) {
  return {
    ...(slot.group ? { group: slot.group } : {}),
    options: slot.options.map((skill) => ({
      skillId: String(skill._id),
      name: skill.name,
      category: skill.category ?? '',
      isPlaceholder: skill.isPlaceholder || false,
      placeholderType: skill.placeholderType,
    })),
  };
}
