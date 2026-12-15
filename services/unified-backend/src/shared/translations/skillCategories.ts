/**
 * Centralized Skill Categories Translation System
 *
 * Le 6 categorie coincidono con le sezioni della pagina «Skill» del regolamento
 * (scripts/seeders/data/skills.csv): non aggiungerne senza aggiornare la pagina.
 *
 * DB stores categories in English, APIs return Italian translations
 * Management operations convert Italian → English before DB save
 */

export type SkillCategory =
  | 'knowledge'
  | 'arts_crafts'
  | 'physical'
  | 'mental'
  | 'social'
  | 'financial';

export const SKILL_CATEGORY_TRANSLATIONS: Record<SkillCategory, string> = {
  knowledge: 'Accademiche',
  arts_crafts: 'Arti e mestieri',
  physical: 'Fisiche',
  mental: 'Mentali',
  social: 'Sociali',
  financial: 'Finanza'
};

export const SKILL_CATEGORY_DESCRIPTIONS: Record<SkillCategory, string> = {
  knowledge: 'Competenze accademiche e sapere intellettuale',
  arts_crafts: 'Talenti creativi, mestieri e competenze tecniche',
  physical: 'Capacità fisiche, atletiche e di combattimento',
  mental: 'Percezione, ricerca, orientamento e abilità pratiche',
  social: 'Capacità di interazione e influenza sociale',
  financial: 'Competenze economiche e patrimonio'
};

/**
 * Translate category from English to Italian
 */
export function translateCategory(category: SkillCategory): string {
  return SKILL_CATEGORY_TRANSLATIONS[category] || category;
}

/**
 * Reverse translation: Italian → English
 * Used in management operations to convert user input back to DB format
 */
export function reverseCategoryTranslation(italianCategory: string): SkillCategory | null {
  const normalized = italianCategory.toLowerCase().trim();

  const entry = Object.entries(SKILL_CATEGORY_TRANSLATIONS)
    .find(([_, italian]) => italian.toLowerCase() === normalized);

  return entry ? (entry[0] as SkillCategory) : null;
}

/**
 * Get Italian description for a category
 */
export function getCategoryDescription(category: SkillCategory): string {
  return SKILL_CATEGORY_DESCRIPTIONS[category] || '';
}

/**
 * Get all categories with Italian translations (for dropdowns, filters)
 */
export function getAllCategoriesItalian(): Array<{ value: SkillCategory; label: string }> {
  return Object.entries(SKILL_CATEGORY_TRANSLATIONS).map(([eng, ita]) => ({
    value: eng as SkillCategory,
    label: ita
  }));
}
