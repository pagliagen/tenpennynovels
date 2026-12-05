/**
 * Wizard Types
 *
 * TypeScript interfaces for Character Creation Wizard.
 * Defines form data structure, validation results, and transformation types.
 *
 * @module types/wizard
 * @since 2.0.0
 */

import type { CharacterStatus } from './character';

/**
 * Skill Breakdown - Granular skill point tracking
 *
 * Used by frontend for budget enforcement.
 * Transformed to VictorianSkills (83 static fields) at submission.
 */
export interface SkillBreakdown {
  /** Computed total: base + requiredBonus + manualPoints + occupationBonus */
  total: number;

  /** Base value from skill definition (e.g., 15 for Accounting) */
  base: number;

  /** Auto-applied for required skills to reach 40 (if < 40) */
  requiredBonus: number;

  /** Player-allocated points (ONLY these count toward budget) */
  manualPoints: number;

  /** Occupation bonus skill: +30 points (can exceed 75, up to 80) */
  occupationBonus: number;

  /** Skill category (Combat, Social, Knowledge, etc.) */
  category?: string;
}

/**
 * Basic Info - Step 1 Data
 */
export interface WizardBasicInfo {
  /** Sola lettura: è `Character.name`, il nome con cui si accede */
  firstName: string;
  lastName: string;
  birthDate: string; // ISO format
  birthPlace: string;
  age: number;
  apparentAge: number;
  gender: 'male' | 'female' | ''; // Empty string = not yet selected (validated before submit)
  height: string; // Format: "5'10\"" or "178 cm"
  weight: string; // Format: "160 lbs" or "72 kg"
  eyeColor: string;
  hairColor: string;
  visibleMarks: string; // Scars, tattoos, etc. (PUBLIC)
  hiddenMarks: string; // Hidden scars, birthmarks (PRIVATE - owner/master only)
  prestavolto: string; // Face claim (VIP/actor/writer who "lends their face")
  maritalStatus: string; // Single, Married, Widowed, Divorced
  illnesses: string;
  educationTitle: string;
  criminalRecord: string;

  // Private health info (PRIVATE - owner/master only)
  pathologies: string; // Patologie croniche (wizard1.png - right column)

  // Step 5 description fields (also in WizardBasicInfo for backend mapping convenience)
  publicDescription?: string; // Public background visible to all
  privateDescription?: string; // Private background visible only to owner/master
  physicalDescription?: string; // Physical appearance description
}

/**
 * Occupation - Step 2 Data
 */
export interface WizardOccupation {
  /** Occupation ID from database */
  occupationId: string;

  /** Current occupation title (user-editable string) */
  currentOccupation: string;

  /** Slot index -> chosen skill ID (for multi-option slots where the player picks one) */
  selectedAlternativeSkills: Record<string, string>;

  /** Slot a scelta ancora senza un'abilità valida (calcolato in autoAssignRequiredSkills) */
  pendingChoiceSlots?: number[];

  /** Flag: occupation bonuses have been applied to skills */
  occupationBonusesApplied: boolean;

  /**
   * Placeholder skill (template) names on this occupation's skill list (e.g., ["Lingua straniera"]).
   * Doubles as the occupation-eligible placeholder set for the EDU/hobby skill point pools:
   * a dynamic skill counts as "occupation" iff its basedOnTemplate is in this list.
   */
  requiredPlaceholderSkills: string[];

  /**
   * Catalog skill IDs on this occupation's skill list: the skill occupying each
   * required slot (fixed or chosen, never the discarded options) plus every
   * bonusSkills entry. Used to classify skill-point spend into the EDUx4
   * (occupation) vs INTx2 (hobby) pool - see lib/utils/skillPools.ts.
   */
  occupationSkillIds: string[];
}

/**
 * Stats - Step 3 Data
 */
export interface WizardStats {
  strength: number;
  dexterity: number;
  intelligence: number;
  constitution: number;
  appearance: number; // APP - Aspetto
  power: number;
  size: number;
  education: number;
  [key: string]: number | undefined; // Allow dynamic access for formula resolution
}

/**
 * Derived Stats - Calculated from base stats
 */
export interface DerivedStats {
  hitPoints: number;    // PV = FLOOR((COS + TAG) / 10)
  sanity: number;       // SAN = POT
  maxSanity: number;    // 99
  bonusDamage: string;  // BD = lookup(FOR + TAG) -> es. "-2", "0", "+1d4"
  ideaRoll: number;     // Tiro Idea = INT
}

/**
 * Background - Step 5 Data
 */
export interface WizardBackground {
  /** 9 structured questions (childhood, family, mentors, etc.) - stored in ICharacter.backgroundResponses (different format, not wizard-managed) */

  /**
   * Backend Character.background schema fields
   * Match the structure in services/unified-backend/src/database/models/Character.ts
   */
  briefHistory?: string; // Storia in breve (max 4000 caratteri)
  significantEvents?: string; // Fatti salienti
  importantRelationships?: string; // Relazioni importanti
  personality?: string; // Personalità
  ideology?: string; // Ideologia/Credo
  significantPlaces?: string; // Luoghi significativi
  fearsAndPhobias?: string; // Paure e fobie (private)
  secrets?: string; // Segreti (private)
  goalsAndMotivations?: string; // Obiettivi e motivazioni
}

/**
 * Dynamic Skill Entry
 *
 * For specializations (Art: Painting, Science: Chemistry, etc.)
 */
export interface DynamicSkill {
  skillId: string;
  name: string;
  specialization?: string;
  /**
   * Specializzazione che occupa lo slot della professione (il "principale"
   * scelto col radio in PlaceholderSkillManager). SOLO questa spende dal pool
   * Professione: l'occupazione mette a listino "Lingua straniera" una volta,
   * non tutte le lingue che il giocatore decide di aggiungere. Le altre sono
   * hobby. Classificazione in isOccupationSkill (lib/utils/skillPools.ts),
   * speculare a characterCreationUtils.ts lato backend.
   *
   * Non derivarlo da `requiredBonus > 0`: il bonus è
   * `max(0, requiredMinimum - base)` e vale 0 se la base del placeholder è già
   * >= requiredMinimum, rendendo il principale indistinguibile dagli altri.
   */
  isPrimary: boolean;
}

/**
 * Complete Wizard Data - All Steps Combined
 */
export interface WizardData {
  currentStep: number;
  basicInfo: WizardBasicInfo;
  occupation: WizardOccupation;
  stats: WizardStats;
  derivedStats: DerivedStats;
  skills: Record<string, SkillBreakdown>; // Dynamic skill map
  dynamicSkills: DynamicSkill[]; // Unlocked specializations
  background: WizardBackground;
}

/**
 * Validation Result
 */
export interface ValidationResult {
  /** Is validation successful? */
  valid: boolean;

  /** Error messages keyed by field name */
  errors: Record<string, string>;

  /** Warnings (non-blocking) */
  warnings?: Record<string, string>;
}

/**
 * Field Validation Error
 */
export interface FieldError {
  field: string;
  message: string;
}

/**
 * Stats Validation Config (from character-creation.json)
 */
export interface StatsConfig {
  basePoints: number; // Usually 20
  totalPoints: number; // Usually 400
  maxStatsAbove80: number; // Usually 2
  creationCap: number; // Usually 85
  gameplayCap: number; // Usually 99
}

/**
 * Skills Validation Config (from character-creation.json)
 */
export interface SkillsConfig {
  totalPointsFormula: string; // "constant:200"
  creationCap: number; // 85
  creationCapWithOccupation: number; // 85, bonus incluso
  gameplayCap: number; // 99
  physicalSkillsExcludeIntBonus: boolean; // true
}

/**
 * Occupation Config (from character-creation.json)
 */
export interface OccupationConfig {
  requiredSkillMinimum: number; // 30
  bonusSkillPoints: number; // 30
  requiredSkillCount: { min: number; max: number }; // { min: 6, max: 6 }
  bonusSkillCount: { min: number; max: number }; // { min: 1, max: 1 }
}

/**
 * Character Creation Complete Config
 */
export interface CharacterCreationConfig {
  stats: StatsConfig;
  skills: SkillsConfig;
  occupation: OccupationConfig;
  formulas: {
    derived: Record<string, string>; // HP, Sanity, Magic, Luck formulas
    damageBonus: Array<{ minTotal: number; maxTotal: number; bonus: string }>;
  };
}

/**
 * Character Create Payload - Backend API Format
 *
 * Transformed from WizardData at submission.
 * Includes field name reconciliation (charm→appearance, birthPlace→birthplace, etc.)
 */
export interface CharacterCreatePayload {
  // Basic info (field name reconciliation)
  surname?: string; // lastName maps directly to surname (optional)
  birthDate?: string; // gg/mm/yyyy format
  birthPlace: string;
  age: number;
  apparentAge: number;
  gender: 'male' | 'female';
  height: string;
  weight: string;
  eyeColor: string;
  hairColor: string;
  visibleMarks: string;
  hiddenMarks: string;
  prestavolto: string;
  maritalStatus: string;
  illnesses: string;
  educationTitle: string;
  criminalRecord: string;
  pathologies?: string;
  occupation: string; // occupationId
  currentOccupation: string;

  // Stats (use "appearance" not "charm")
  stats: {
    strength: number;
    dexterity: number;
    intelligence: number;
    constitution: number;
    appearance: number;
    power: number;
    size: number;
    education: number;
    // Derived (pre-calculated by wizard, recalculated by backend pre-save hook)
    sanity: number;
    maxSanity: number;
    hitPoints: number;
    bonusDamage: string;
    ideaRoll: number;
  };

  // Skills (transformed to VictorianSkills - 83 static fields)
  skills: Record<string, number>; // Will be cast to VictorianSkills

  // Description fields (from Step 5)
  publicDescription?: string;
  privateDescription?: string;
  physicalDescription?: string;

  // Background structured fields
  background?: {
    briefHistory?: string; // Storia in breve
    significantEvents?: string; // Fatti salienti
    importantRelationships?: string; // Relazioni importanti
    personality?: string; // Personalità
    ideology?: string; // Ideologia/Credo
    significantPlaces?: string; // Luoghi significativi
    fearsAndPhobias?: string; // Paure e fobie (private)
    secrets?: string; // Segreti (private)
    goalsAndMotivations?: string; // Obiettivi e motivazioni
  };

  /** Scelte degli slot a più opzioni: indice slot -> skillId */
  selectedAlternativeSkills?: Record<string, string>;

  // Dynamic skills (placeholder specializations like "Lingua straniera (Francese)")
  dynamicSkills?: Array<{
    /** Chiave con cui la specializzazione vive in `skills` lato wizard. Persistita
     *  per poter ricostruire il breakdown al reload: le chiavi non-ObjectId sono
     *  scartate dal filtro di CharacterController.updateCharacter, quindi il
     *  punteggio di una skill dinamica sopravvive solo qui dentro. */
    skillId: string;
    skillName: string;
    basedOnTemplate: string;
    customValue: string;
    /** true = specializzazione che occupa lo slot della professione (vedi DynamicSkill) */
    isPrimary: boolean;
    value: number;
    base: number;
    requiredBonus: number;
    manualPoints: number;
    occupationBonus: number;
    category: string;
  }>;

  // Metadata
  status: CharacterStatus; // Always 'DRAFT' initially
}

/**
 * Occupation Definition
 *
 * From backend or static config.
 */
export interface Occupation {
  _id: string;
  name: string;
  category: string;
  description: string;

  /** Slot-based required skills: 1 option = fixed, N options = player picks one */
  requiredSkillSlots: Array<{
    options: Array<{
      skillId: string;
      name: string;
      isPlaceholder?: boolean;
      placeholderType?: string;
    }>;
  }>;

  /** Bonus skills with automatic bonuses */
  bonusSkills: Array<{
    skillId: string;
    name: string;
    bonusValue: number;
  }>;
}

/**
 * Skill Definition
 *
 * From backend or static config.
 */
export interface SkillDefinition {
  name: string;
  base: number; // Base value (e.g., 15 for Accounting)
  category: string; // Combat, Social, Knowledge, etc.
  description: string;
  isPhysical?: boolean; // If true, doesn't get INT bonus
  allowsSpecialization?: boolean; // Art, Science, Language, etc.
}
