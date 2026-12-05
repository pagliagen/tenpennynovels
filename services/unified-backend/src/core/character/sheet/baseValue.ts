/**
 * Valore di partenza di un'abilità. Unico punto che lo interpreta: numero,
 * "VALUE:XX" o "FORMULA:STAT[/N]" (caratteristica, eventualmente divisa e
 * arrotondata per difetto: Schivare = "FORMULA:DEX/2").
 * Speculare a resolveSkillBaseValue in apps/game/src/store/wizardStore.ts.
 */

export const SKILL_BASE_FORMULA = /^FORMULA:(STR|DEX|INT|CON|APP|POW|SIZ|EDU)(?:\/([2-9]))?$/;

const STAT_NAMES: Record<string, string> = {
  STR: 'strength', DEX: 'dexterity', INT: 'intelligence', CON: 'constitution',
  APP: 'appearance', POW: 'power', SIZ: 'size', EDU: 'education',
};

export function resolveSkillBase(baseValue: unknown, stats?: object | null): number {
  if (typeof baseValue === 'number') return baseValue;
  if (typeof baseValue !== 'string') return 0;

  const formula = SKILL_BASE_FORMULA.exec(baseValue);
  if (formula) {
    const stat = (stats as Record<string, unknown> | null | undefined)?.[STAT_NAMES[formula[1]!]!];
    return Math.floor((Number(stat) || 0) / Number(formula[2] ?? 1));
  }

  return Number.parseInt(baseValue.replace('VALUE:', ''), 10) || 0;
}
