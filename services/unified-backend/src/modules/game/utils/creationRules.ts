/**
 * Regole di creazione che il regolamento fissa oltre ai budget di punti.
 * Speculari nel wizard: apps/game/src/lib/utils/creationRules.ts.
 */

/** Sotto i 18 anni non si gioca, qualunque cosa dica la configurazione */
export const MINIMUM_AGE = 18;
export const MAX_FOREIGN_LANGUAGES = 3;

export function ageProblem(
  label: string,
  age: number | undefined | null,
  limits: { min: number; max: number }
): string | null {
  const min = Math.max(limits.min, MINIMUM_AGE);
  if (age && age >= min && age <= limits.max) return null;
  return `${label} deve essere tra ${min} e ${limits.max} anni (attuale: ${age || 'non impostata'})`;
}

/** Abilità governate solo dal master (es. Occultismo): in creazione non ci si spendono punti */
export function lockedSkillProblem(
  skill: { name: string; lockedForPlayer?: boolean },
  pointsSpent: number
): string | null {
  if (!skill.lockedForPlayer || pointsSpent === 0) return null;
  return `L'abilità "${skill.name}" la assegna solo il master: togli i punti spesi`;
}

export function languageProblem(
  catalog: Array<{ name?: string; placeholderType?: string }>,
  dynamicSkills: Array<{ basedOnTemplate: string }>
): string | null {
  const templates = new Set(catalog.filter((s) => s.placeholderType === 'lingua').map((s) => s.name));
  const count = dynamicSkills.filter((s) => templates.has(s.basedOnTemplate)).length;
  if (count <= MAX_FOREIGN_LANGUAGES) return null;
  return `Puoi conoscere al massimo ${MAX_FOREIGN_LANGUAGES} lingue straniere (ora: ${count})`;
}
