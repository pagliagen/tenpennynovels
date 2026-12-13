import { Character, ICharacter, SkillBreakdown } from '@core/character/models/Character';
import { resolveSkillBase } from '@core/character/sheet/baseValue';
import { Skill } from '@database/models';
import {
  Occupation,
  assignSlots,
  isChoiceSlot,
  recalculateOccupationSkills,
  resolveSlots,
  SlotSkill,
  IOccupation,
} from '@features/occupazioni/api';
import { CharacterCreationConfig, calculateStatFormula } from '@shared/services/CharacterCreationConfigService';
import { logger } from '../logger';
import { ageProblem, languageProblem, lockedSkillProblem } from './creationRules';

/**
 * Character Creation Utilities
 *
 * Helper functions for the new character creation system based on Call of Cthulhu rules.
 * Implements the new occupation system with required skills (6) and bonus skills (1-2).
 */

/**
 * Punti "liberi" (pool base): unica sorgente di verità.
 *
 * Il valore vive in SystemConfiguration come formula
 * (`character_creation_skills_total_points_formula`, default `constant:200`).
 * Chiunque debba conoscere il pool base DEVE passare da qui: prima esistevano
 * tre parser duplicati (qui, in CharacterCreationController e in
 * CharacterCreationConfigService) e due fallback diversi (200 e 250), quindi
 * lo stesso personaggio riceveva un budget diverso a seconda dell'endpoint
 * che rispondeva.
 *
 * `formula:` non è implementato (nessun uso reale): logga e ricade sul default.
 */
export const DEFAULT_BASE_SKILL_POINTS = 200;

export function parseBaseSkillPoints(formula: string | undefined): number {
  if (formula?.startsWith('constant:')) {
    const parsed = Number.parseInt(formula.replace('constant:', ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_BASE_SKILL_POINTS;
  }
  if (formula) {
    logger.warn('Formula-based skill points not implemented, falling back to default', {
      formula,
      fallback: DEFAULT_BASE_SKILL_POINTS,
    });
  }
  return DEFAULT_BASE_SKILL_POINTS;
}

interface SkillPointsCalculation {
  basePool: number; // Punti liberi, spendibili su qualsiasi abilità
  occPool: number; // EDU x N, spendable ONLY on occupation-eligible skills
  hobbyPool: number; // INT x N, spendable ONLY on non-occupation skills
  totalAvailable: number; // basePool + occPool + hobbyPool
  occupationRequiredSkills: number; // Number of skills that must be improved (always 6)
  skillCap: number; // Maximum value per skill during creation (default 85)
  finalSkillCap: number; // Maximum value after occupation bonuses (default 80)
}

/**
 * The set of skills considered "occupation-eligible": the skills that occupy a
 * required slot (fixed ones plus the player's choices, never the discarded
 * options) plus every bonus skill. Placeholder skills (e.g. "Lingua straniera")
 * are tracked by name, since their dynamic entries have no catalog skill ID.
 */
interface OccupationSkillSet {
  skillIds: Set<string>;
  placeholderNames: Set<string>;
}

/**
 * Una specializzazione di placeholder (es. "Lingua straniera (Francese)") pesca dal
 * pool Professione SOLO se è la principale — quella che occupa lo slot — e solo se
 * il template è sul listino dell'occupazione. Il listino concede UNA lingua: prima
 * bastava che il template fosse fra i placeholderNames e ogni lingua extra
 * consumava il pool EDUxN.
 *
 * `isPrimary` è stato introdotto dopo: sui draft che non ce l'hanno si ricade sul
 * marcatore implicito di allora, requiredBonus > 0.
 * Speculare a isOccupationSkill in apps/game/src/lib/utils/skillPools.ts.
 */
function isDynamicOccupationSkill(
  dynamicEntry: { basedOnTemplate: string; isPrimary?: boolean; requiredBonus?: number },
  occSkillSet: OccupationSkillSet
): boolean {
  if (!occSkillSet.placeholderNames.has(dynamicEntry.basedOnTemplate)) return false;
  return dynamicEntry.isPrimary ?? (dynamicEntry.requiredBonus || 0) > 0;
}

export function buildOccupationSkillSet(assigned: SlotSkill[], bonus: SlotSkill[]): OccupationSkillSet {
  const skillIds = new Set<string>();
  const placeholderNames = new Set<string>();

  for (const skill of [...assigned, ...bonus]) {
    if (skill.isPlaceholder) {
      placeholderNames.add(skill.name);
    } else {
      skillIds.add(String(skill._id));
    }
  }

  return { skillIds, placeholderNames };
}

interface CharacterValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Calculate available skill points for a character
 *
 * Three pools:
 * - basePool: flat value from SystemConfiguration (default 200, replaces old formula 200+INT/2),
 *   spendable on any skill.
 * - occPool: EDU x N (config.skills.occupationPointsFormula), spendable ONLY on occupation skills.
 * - hobbyPool: INT x N (config.skills.hobbyPointsFormula), spendable ONLY on non-occupation skills.
 *
 * @param character - The character object
 * @param config - Character creation configuration
 * @param totalSkillPoints - Pool base già risolto (opzionale); se assente si deriva da config
 * @returns Skill points calculation breakdown
 */
export function calculateAvailableSkillPoints(
  character: ICharacter,
  config: CharacterCreationConfig,
  totalSkillPoints?: number
): SkillPointsCalculation {
  // Pool base da SystemConfiguration. Il parametro esiste solo per i chiamanti
  // che l'hanno già risolto; senza, lo si deriva dalla stessa config - mai un
  // literal diverso, vedi parseBaseSkillPoints.
  const basePool = totalSkillPoints ?? parseBaseSkillPoints(config.skills.totalPointsFormula);

  const occPool = Math.max(0, calculateStatFormula(
    config.skills.occupationPointsFormula || 'EDUx4',
    'EDU',
    character.stats.education
  ));
  const hobbyPool = Math.max(0, calculateStatFormula(
    config.skills.hobbyPointsFormula || 'INTx2',
    'INT',
    character.stats.intelligence
  ));

  const totalAvailable = basePool + occPool + hobbyPool;

  // Skill caps from config
  const skillCap = config.skills.creationCap || 85;
  const finalSkillCap = config.skills.creationCapWithOccupation || 85;

  logger.debug('Calculating skill points', {
    characterId: character._id.toString(),
    intelligence: character.stats.intelligence,
    education: character.stats.education,
    basePool,
    occPool,
    hobbyPool,
    totalAvailable,
    skillCap,
    finalSkillCap
  });

  return {
    basePool,
    occPool,
    hobbyPool,
    totalAvailable,
    occupationRequiredSkills: 6, // Always 6 required skills per occupation
    skillCap,
    finalSkillCap
  };
}

/**
 * Riscrive sul personaggio base, bonus requisito e bonus professione calcolati
 * dal server: il client può decidere solo i manualPoints. Il chiamante salva.
 */
function applyRecalculatedSkills(
  character: ICharacter,
  rules: { catalog: SlotSkill[]; assigned: SlotSkill[]; bonuses: Map<string, number>; requiredMinimum: number }
): void {
  const raw = character.skills as unknown;
  const current: Record<string, number | SkillBreakdown> =
    raw instanceof Map
      ? Object.fromEntries([...raw.entries()].filter(([key]) => !String(key).startsWith('$__')))
      : { ...(raw as Record<string, number | SkillBreakdown>) };

  // toObject: i sottodocumenti Mongoose non si copiano campo per campo
  const dynamicEntries = (character.dynamicSkills || []).map((entry) => {
    const doc = entry as typeof entry & { toObject?: () => typeof entry };
    return typeof doc.toObject === 'function' ? doc.toObject() : { ...entry };
  });

  const next = recalculateOccupationSkills({
    ...rules,
    skills: current,
    dynamicSkills: dynamicEntries,
    resolveBase: (baseValue) =>
      resolveSkillBase(baseValue, character.stats),
  });

  if (raw instanceof Map) {
    for (const [key, value] of Object.entries(next.skills)) raw.set(key, value);
  } else {
    character.skills = next.skills as ICharacter['skills'];
  }
  character.dynamicSkills = dynamicEntries.map((entry, i) => ({ ...entry, ...next.dynamicSkills[i] }));

  const doc = character as ICharacter & { markModified?: (path: string) => void };
  doc.markModified?.('skills');
  doc.markModified?.('dynamicSkills');
}

/**
 * Validate character for submission/approval
 *
 * Checks:
 * - All required fields are present
 * - Stats total is within allowed range (config points + minimums)
 * - Skills total doesn't exceed available points
 * - All required skills for occupation have been improved
 * - No skill exceeds the cap
 * - Character has selected an occupation
 * - Background is complete
 *
 * @param character - The character to validate
 * @param config - Character creation configuration
 * @returns Validation result with errors and warnings
 */
export async function validateCharacterSubmission(character: ICharacter, config: CharacterCreationConfig): Promise<CharacterValidationResult> {
  const result: CharacterValidationResult = {
    isValid: true,
    errors: [],
    warnings: []
  };

  logger.info('Validating character for submission', {
    characterId: character._id.toString(),
    characterName: character.name,
    playerStatus: character.playerStatus
  });

  // ====== BASIC INFO VALIDATION ======
  if (!character.name || character.name.trim() === '' || character.name === 'New Character') {
    result.errors.push('Il nome del personaggio è obbligatorio');
    result.isValid = false;
  }

  for (const problem of [
    ageProblem('L\'età del personaggio', character.age, config.limits.age),
    ageProblem('L\'età apparente del personaggio', character.apparentAge, config.limits.age),
  ]) {
    if (problem) {
      result.errors.push(problem);
      result.isValid = false;
    }
  }

  if (!character.gender) {
    result.errors.push('Il genere del personaggio è obbligatorio');
    result.isValid = false;
  }

  // Stessi campi obbligatori del wizard: segni particolari, patologie e fedina restano facoltativi.
  const requiredTexts: Array<[string | undefined, string]> = [
    [character.surname, 'Il cognome'],
    [character.height, 'L\'altezza'],
    [character.weight, 'Il peso'],
    [character.eyeColor, 'Il colore degli occhi'],
    [character.hairColor, 'Il colore dei capelli'],
    [character.maritalStatus, 'Lo stato civile'],
    [character.educationTitle, 'Il titolo di studio'],
    [character.currentOccupation, 'L\'occupazione attuale']
  ];
  for (const [value, label] of requiredTexts) {
    if (!String(value ?? '').trim()) {
      result.errors.push(`${label}: campo obbligatorio`);
      result.isValid = false;
    }
  }

  // ====== STATS VALIDATION ======
  // Use the config object passed in (loaded via CharacterCreationConfigService.loadConfig())
  // to ensure consistency with what the API serves to the frontend.
  const statTotal = config.stats.totalPoints ?? 400;
  const statMinimum = config.stats.basePoints ?? 20;
  const maxStatsAbove80 = config.stats.maxStatsAbove80 || 2;
  const statCreationCap = config.stats.creationCap || 85;

  // Calculate minimum points from config
  const minStats = {
    strength: statMinimum,
    size: statMinimum,
    dexterity: statMinimum,
    constitution: statMinimum,
    intelligence: statMinimum,
    education: statMinimum,
    power: statMinimum,
    appearance: statMinimum
  };

  const minimumTotal = Object.values(minStats).reduce((sum, val) => sum + val, 0);

  // Check each stat against minimum (no mapping needed - model now uses 'appearance')
  let statsAbove80 = 0;
  for (const [statName, minValue] of Object.entries(minStats)) {
    const currentValue = (character.stats as Record<string, number>)[statName] || 0;

    if (currentValue < minValue) {
      // Translate stat names to Italian
      const statNames: { [key: string]: string } = {
        strength: 'Forza',
        size: 'Taglia',
        dexterity: 'Destrezza',
        constitution: 'Costituzione',
        intelligence: 'Intelligenza',
        education: 'Educazione',
        power: 'Potere',
        appearance: 'Fascino'
      };
      const statNameIt = statNames[statName] || statName;
      result.errors.push(`${statNameIt} non può essere inferiore a ${minValue} (attuale: ${currentValue})`);
      result.isValid = false;
    }

    if (currentValue > 80) {
      statsAbove80++;
    }
  }

  // Check total points (all stats count toward 400 budget, including minimums)
  const actualTotal = Object.values(character.stats).reduce((sum, val) => sum + val, 0);

  if (actualTotal < statTotal) {
    result.errors.push(`Il totale delle caratteristiche deve essere ${statTotal} (attuale: ${actualTotal}, mancanti: ${statTotal - actualTotal})`);
    result.isValid = false;
  } else if (actualTotal > statTotal) {
    result.errors.push(`Hai superato il budget di punti caratteristica (totale: ${actualTotal}, massimo: ${statTotal})`);
    result.isValid = false;
  }

  if (statsAbove80 > maxStatsAbove80) {
    result.errors.push(`Massimo ${maxStatsAbove80} caratteristiche possono essere sopra 80 (ne hai ${statsAbove80})`);
    result.isValid = false;
  }

  // ====== OCCUPATION VALIDATION ======
  if (!character.occupation) {
    result.errors.push('Il personaggio deve selezionare un\'esperienza pregressa');
    result.isValid = false;
    return result; // Can't validate skills without occupation
  }

  const occupation = await Occupation.findById(character.occupation).lean() as {
    requiredSkillSlots?: Array<{ options?: unknown[]; group?: string }>;
    bonusSkills?: Array<{ skillId: unknown; bonusValue?: number }>;
  } | null;

  if (!occupation) {
    result.errors.push('L\'esperienza pregressa selezionata non è stata trovata nel database');
    result.isValid = false;
    return result;
  }

  const catalog = (await Skill.find().lean()) as unknown as SlotSkill[];
  const catalogById = new Map(catalog.map((skill) => [String(skill._id), skill]));
  const slots = resolveSlots(occupation.requiredSkillSlots, catalog);
  const { assigned, problems } = assignSlots(slots, character.selectedAlternativeSkills);
  const assignedSkills = assigned.filter((skill): skill is SlotSkill => skill !== null);

  const bonuses = new Map<string, number>();
  const bonusSkillDocs: SlotSkill[] = [];
  for (const bonus of occupation.bonusSkills ?? []) {
    const skill = catalogById.get(String(bonus.skillId));
    if (!skill) continue;
    bonuses.set(String(skill._id), bonus.bonusValue || config.occupation.bonusSkillPoints);
    bonusSkillDocs.push(skill);
  }

  const requiredSkillMinimum = config.occupation.requiredSkillMinimum || 30;
  applyRecalculatedSkills(character, {
    catalog,
    assigned: assignedSkills,
    bonuses,
    requiredMinimum: requiredSkillMinimum,
  });

  // ====== SKILLS VALIDATION ======
  const skillPoints = calculateAvailableSkillPoints(character, config);
  const skillCap = skillPoints.skillCap;
  const finalSkillCap = skillPoints.finalSkillCap;

  // Occupation-eligible skill set, for the EDU-pool / INT-pool split.
  const occSkillSet = buildOccupationSkillSet(assignedSkills, bonusSkillDocs);

  // Calculate points spent, split by pool (occupation-eligible vs hobby)
  let spentOcc = 0;
  let spentHobby = 0;
  const countedDynamicSkillNames = new Set<string>();

  // Handle Mongoose Map - convert to object and filter out internal properties
  let skillsObj: Record<string, number | SkillBreakdown> = {};
  if (character.skills instanceof Map) {
    character.skills.forEach((value, key) => {
      if (!key.startsWith('$__')) {
        skillsObj[key] = value;
      }
    });
  } else {
    skillsObj = (character.skills || {}) as Record<string, number | SkillBreakdown>;
  }

  const skillEntries = Object.entries(skillsObj);

  for (const [skillKey, skillValue] of skillEntries) {
    // Skip Mongoose internal properties
    if (skillKey.startsWith('$__')) {
      continue;
    }

    // Fetch skill by ID (keys are ObjectId strings now, not skill names)
    let skill;
    if (skillKey.match(/^[0-9a-f]{24}$/i)) {
      // ObjectId format - search by ID
      skill = await Skill.findById(skillKey);
    } else {
      // Legacy name format - search by name (for backward compatibility)
      skill = await Skill.findOne({ name: skillKey });
    }

    // Handle granular skill breakdown (object) vs simple number
    let totalValue: number;
    let manualPoints: number = 0;
    let requiredBonus: number = 0;
    let occupationBonus: number = 0;
    let skillDisplayName: string;

    let isOccupationSkill = false;

    if (!skill) {
      // Check if this is a dynamic/placeholder skill keyed by its full name (legacy
      // format - the current wizard keys character.skills by a synthetic skillId that
      // never survives CharacterController's ObjectId-format filter, so dynamic skill
      // points normally live ONLY in character.dynamicSkills[] - see the dedicated
      // loop below this one, which is what actually counts them for fresh characters).
      const dynamicEntry = (character.dynamicSkills || []).find(
        (ds) => ds.skillName === skillKey
      );

      if (!dynamicEntry) {
        result.warnings.push(`Abilità "${skillKey}" non trovata nel database`);
        continue;
      }

      countedDynamicSkillNames.add(dynamicEntry.skillName);

      // Dynamic skill found — use its breakdown directly and count the points
      skillDisplayName = dynamicEntry.skillName;
      isOccupationSkill = isDynamicOccupationSkill(dynamicEntry, occSkillSet);

      if (typeof skillValue === 'object' && skillValue !== null && 'total' in skillValue) {
        const breakdown = skillValue as SkillBreakdown;
        totalValue = breakdown.total;
        manualPoints = breakdown.manualPoints || 0;
        requiredBonus = breakdown.requiredBonus || 0;
        occupationBonus = breakdown.occupationBonus || 0;
      } else {
        totalValue = typeof skillValue === 'number' ? skillValue : 0;
        manualPoints = totalValue;
      }
    } else {
      skillDisplayName = skill.name;
      isOccupationSkill = occSkillSet.skillIds.has(skill._id.toString());

      if (typeof skillValue === 'object' && skillValue !== null && 'total' in skillValue) {
        const breakdown = skillValue as SkillBreakdown;
        totalValue = breakdown.total;
        manualPoints = breakdown.manualPoints || 0;
        requiredBonus = breakdown.requiredBonus || 0;
        occupationBonus = breakdown.occupationBonus || 0;
      } else {
        totalValue = typeof skillValue === 'number' ? skillValue : 0;
        const baseValue = resolveSkillBase(skill.baseValue, character.stats);
        manualPoints = Math.max(0, totalValue - baseValue);
      }
    }

    // Budget calculation: manualPoints + requiredBonus count, occupationBonus does NOT
    const pointsSpent = manualPoints + requiredBonus;

    const locked = skill ? lockedSkillProblem(skill, pointsSpent) : null;
    if (locked) {
      result.errors.push(locked);
      result.isValid = false;
    }
    if (isOccupationSkill) {
      spentOcc += pointsSpent;
    } else {
      spentHobby += pointsSpent;
    }

    // Check cap (allow final cap if occupation bonuses applied)
    const maxAllowed = character.occupationBonusesApplied ? finalSkillCap : skillCap;

    if (totalValue > maxAllowed) {
      result.errors.push(`L'abilità "${skillDisplayName}" supera il limite (${totalValue} > ${maxAllowed})`);
      result.isValid = false;
    }
  }

  // Dynamic/placeholder skills (e.g. "Lingua straniera (Italiano)") normally live ONLY
  // here, not in character.skills - see the comment above. Count them directly from
  // their own breakdown fields, skipping any already counted via the legacy name-keyed
  // path above to avoid double-counting.
  for (const dynamicEntry of character.dynamicSkills || []) {
    if (countedDynamicSkillNames.has(dynamicEntry.skillName)) continue;

    const manualPoints = dynamicEntry.manualPoints || 0;
    const requiredBonus = dynamicEntry.requiredBonus || 0;
    const pointsSpent = manualPoints + requiredBonus;
    const isOccupationSkill = isDynamicOccupationSkill(dynamicEntry, occSkillSet);

    if (isOccupationSkill) {
      spentOcc += pointsSpent;
    } else {
      spentHobby += pointsSpent;
    }

    const maxAllowed = character.occupationBonusesApplied ? finalSkillCap : skillCap;
    if (dynamicEntry.value > maxAllowed) {
      result.errors.push(`L'abilità "${dynamicEntry.skillName}" supera il limite (${dynamicEntry.value} > ${maxAllowed})`);
      result.isValid = false;
    }
  }

  const languages = languageProblem(catalog, character.dynamicSkills || []);
  if (languages) {
    result.errors.push(languages);
    result.isValid = false;
  }

  // Feasibility check across the 3 pools: the flexible base pool covers whatever
  // overflows the earmarked occupation/hobby pools, but not beyond its own size.
  const overflowOcc = Math.max(0, spentOcc - skillPoints.occPool);
  const overflowHobby = Math.max(0, spentHobby - skillPoints.hobbyPool);
  const skillPointsSpent = spentOcc + spentHobby;

  if (overflowOcc + overflowHobby > skillPoints.basePool) {
    result.errors.push(
      `Punti abilità: superati i pool disponibili (Professione: ${spentOcc}/${skillPoints.occPool}, ` +
      `Hobby: ${spentHobby}/${skillPoints.hobbyPool}, Base: ${overflowOcc + overflowHobby}/${skillPoints.basePool})`
    );
    result.isValid = false;
  } else if (skillPointsSpent < skillPoints.totalAvailable) {
    result.errors.push(`Devi spendere tutti i punti abilità (spesi: ${skillPointsSpent}, disponibili: ${skillPoints.totalAvailable}, rimanenti: ${skillPoints.totalAvailable - skillPointsSpent})`);
    result.isValid = false;
  } else if (skillPointsSpent > skillPoints.totalAvailable) {
    result.errors.push(`Hai superato i punti abilità disponibili (spesi: ${skillPointsSpent}, disponibili: ${skillPoints.totalAvailable})`);
    result.isValid = false;
  }

  // Ogni slot deve avere la sua abilità (distinta dalle altre) al minimo richiesto
  for (const { slotIndex, problem } of problems) {
    const reason = {
      missing: 'scegli un\'abilità',
      invalid: 'l\'abilità scelta non è fra quelle ammesse',
      duplicate: 'l\'abilità scelta occupa già un altro requisito',
    }[problem];
    const names = slots[slotIndex]?.options.map((o) => o.name).join(', ') ?? '';
    result.errors.push(`Requisito ${slotIndex + 1} (${names}): ${reason}`);
    result.isValid = false;
  }

  assigned.forEach((skill, slotIndex) => {
    if (!skill) return;
    const slot = slots[slotIndex];
    const label = slot && isChoiceSlot(slot) ? `Abilità scelta "${skill.name}"` : `Abilità richiesta "${skill.name}"`;

    if (skill.isPlaceholder) {
      const primary = (character.dynamicSkills || []).find(
        (ds) => ds.basedOnTemplate === skill.name && ds.isPrimary
      );
      if (!primary || primary.value < requiredSkillMinimum) {
        result.errors.push(`${label}: serve una specializzazione principale con almeno ${requiredSkillMinimum} punti`);
        result.isValid = false;
      }
      return;
    }

    const value = (character.skills instanceof Map
      ? character.skills.get(String(skill._id))
      : (character.skills as Record<string, number | SkillBreakdown>)?.[String(skill._id)]) as
      number | SkillBreakdown | undefined;
    const total = typeof value === 'object' && value !== null ? value.total : value ?? 0;
    if (total < requiredSkillMinimum) {
      result.errors.push(`${label} deve avere almeno ${requiredSkillMinimum} punti`);
      result.isValid = false;
    }
  });

  // ====== BACKGROUND VALIDATION ======
  // Check required background fields directly (don't rely on backgroundCompleted flag)
  const backgroundErrors: string[] = [];

  // Required: structured background fields
  if (character.background) {
    if (!character.background.briefHistory || character.background.briefHistory.trim().length < 50) {
      backgroundErrors.push(`La storia breve deve essere di almeno 50 caratteri (attuale: ${character.background.briefHistory?.trim().length || 0})`);
    }

    if (!character.background.personality || character.background.personality.trim().length < 50) {
      backgroundErrors.push(`La descrizione della personalità deve essere di almeno 50 caratteri (attuale: ${character.background.personality?.trim().length || 0})`);
    }
  } else {
    backgroundErrors.push('Il background del personaggio deve essere completato');
  }

  // Add all background errors
  if (backgroundErrors.length > 0) {
    result.errors.push(...backgroundErrors);
    result.isValid = false;
  }

  logger.info('Character validation completed', {
    characterId: character._id.toString(),
    isValid: result.isValid,
    errorCount: result.errors.length,
    warningCount: result.warnings.length
  });

  return result;
}

/**
 * Check if a character meets the prerequisites for an occupation
 *
 * @param character - The character to check
 * @param occupation - The occupation to check against
 * @returns Object with canAccess boolean and list of issues
 */
export async function checkOccupationPrerequisites(
  character: ICharacter,
  occupation: IOccupation
): Promise<{ canAccess: boolean; issues: string[] }> {
  const issues: string[] = [];

  // Use the method from Occupation model if available
  const occupationWithMethods = occupation as IOccupation & { checkPrerequisites?: (character: ICharacter, skills: unknown[], occupations: unknown[]) => { canAccess: boolean; issues: string[] } };
  if (typeof occupationWithMethods.checkPrerequisites === 'function') {
    return occupationWithMethods.checkPrerequisites(character, [], []);
  }

  return {
    canAccess: issues.length === 0,
    issues
  };
}
