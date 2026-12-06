import { compareSuccessDegrees, type SuccessDegree } from '@modules/game/utils/successDegrees';

export type CombatCategory = 'combat_unarmed' | 'combat_melee' | 'combat_ranged';

export interface DefenseOption {
  skillName: string;
  label: string;
  specialRule?: 'strict_higher';
}

const MELEE_WEAPON_SKILLS = ['Armi da botta', 'Armi da taglio'];

/**
 * Difese ammesse dal regolamento: si schiva sempre; un attacco a mani nude si
 * para col Corpo a corpo; un'arma bianca si para solo con quella che si ha in
 * mano, o si prova il disarmo; contro un'arma a distanza resta il disarmo
 * ravvicinato (la distanza non è modellata: la giudica chi gioca).
 */
export function defenseOptions(category: CombatCategory, equippedSkills: string[]): DefenseOption[] {
  const options: DefenseOption[] = [{ skillName: 'Schivare', label: 'Schivata' }];

  if (category === 'combat_unarmed') {
    options.push({ skillName: 'Corpo a corpo', label: 'Parata (Corpo a corpo)' });
    return options;
  }

  if (category === 'combat_melee') {
    for (const skillName of MELEE_WEAPON_SKILLS) {
      if (equippedSkills.includes(skillName)) options.push({ skillName, label: `Parata (${skillName})` });
    }
  }

  options.push({
    skillName: 'Corpo a corpo',
    label: category === 'combat_ranged'
      ? 'Disarmo ravvicinato (serve un grado superiore)'
      : 'Disarmo (serve un grado superiore)',
    specialRule: 'strict_higher'
  });
  return options;
}

const RANK: Record<SuccessDegree, number> = { fumble: 0, failure: 0, normal: 1, hard: 2, extreme: 3, critical: 4 };

/** Esito di un attacco fisico a cui il difensore ha risposto tirando */
export function combatOutcome(
  attack: SuccessDegree,
  defense: SuccessDegree,
  attackRoll: number,
  defenseRoll: number,
  specialRule?: string
): 'hit' | 'miss' | 'disarm' {
  if (specialRule === 'strict_higher') {
    if (RANK[defense] > RANK[attack]) return 'disarm';
    return RANK[attack] > 0 ? 'hit' : 'miss';
  }
  return compareSuccessDegrees(attack, defense, attackRoll, defenseRoll) > 0 ? 'hit' : 'miss';
}
