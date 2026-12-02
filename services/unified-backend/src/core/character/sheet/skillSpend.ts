/** Regole della crescita: 1 punto = +1%, tetto 99 */
export const SKILL_CAP = 99;

export interface SkillBreakdownLike {
  total?: number;
  base?: number;
  requiredBonus?: number;
  manualPoints?: number;
  occupationBonus?: number;
  category?: string;
}

export function skillTotal(breakdown: SkillBreakdownLike): number {
  return (breakdown.base ?? 0) + (breakdown.requiredBonus ?? 0) + (breakdown.manualPoints ?? 0) + (breakdown.occupationBonus ?? 0);
}

/** `null` se l'aumento supererebbe il tetto */
export function applySkillPoints(current: SkillBreakdownLike, points: number): SkillBreakdownLike | null {
  const next = { ...current, manualPoints: (current.manualPoints ?? 0) + points };
  next.total = skillTotal(next);
  return next.total > SKILL_CAP ? null : next;
}

/** Valore di partenza di un'abilità mai toccata: fisso o pari a una caratteristica */
export function calculateSkillBaseValue(skill: any, character: any): number {
  if (typeof skill.baseValue === 'number') {
    return skill.baseValue;
  }
  if (typeof skill.baseValue === 'string') {
    if (skill.baseValue.startsWith('VALUE:')) {
      return Number.parseInt(skill.baseValue.replace('VALUE:', '')) || 0;
    }
    if (skill.baseValue.startsWith('FORMULA:')) {
      const characteristic = skill.baseValue.replace('FORMULA:', '');
      return character.stats?.[characteristic.toLowerCase()] || character.currentStats?.[characteristic.toLowerCase()] || 0;
    }
  }
  return 0;
}
