/**
 * Slot delle abilità richieste di un'esperienza pregressa. Funzioni pure.
 *
 * Uno slot può essere:
 * - fisso: una sola opzione;
 * - a scelta fra un elenco: più opzioni;
 * - a scelta in un sottogruppo (`group`): le opzioni si ricavano dalla
 *   `category` delle abilità, quindi un'abilità nuova entra da sola.
 *
 * Conta come "di professione" solo l'abilità fissa o quella scelta, e la stessa
 * abilità non può occupare due slot.
 */

export const SKILL_GROUPS = ['accademiche', 'arti_mestieri'] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

/** Sottogruppi della pagina "Skill" del regolamento, espressi come category */
export const SKILL_GROUP_CATEGORIES: Record<SkillGroup, readonly string[]> = {
  accademiche: ['knowledge'],
  arti_mestieri: ['artistic', 'technical'],
};

/** Lingua Madre vale già quanto Educazione: sceglierla svuoterebbe lo slot */
const EXCLUDED_FROM_GROUPS: readonly string[] = ['Lingua Madre'];

export interface SlotSkill {
  _id: unknown;
  name: string;
  category?: string;
  baseValue?: string | number;
  isPlaceholder?: boolean;
  placeholderType?: string;
  visible?: boolean;
  lockedForPlayer?: boolean;
}

export interface RawSlot {
  options?: unknown[];
  group?: string | null;
}

export interface ResolvedSlot<S extends SlotSkill = SlotSkill> {
  group?: SkillGroup;
  options: S[];
}

export type SlotChoices = Map<string, unknown> | Record<string, unknown> | null | undefined;

export type SlotProblem = 'missing' | 'invalid' | 'duplicate';

export interface SlotAssignment<S extends SlotSkill = SlotSkill> {
  /** Stesso indice degli slot: l'abilità che lo occupa, o null */
  assigned: Array<S | null>;
  problems: Array<{ slotIndex: number; problem: SlotProblem }>;
}

export function isSkillGroup(value: unknown): value is SkillGroup {
  return typeof value === 'string' && (SKILL_GROUPS as readonly string[]).includes(value);
}

function idOf(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) {
    return String((value as { _id: unknown })._id);
  }
  return String(value);
}

export function skillsOfGroup<S extends SlotSkill>(group: SkillGroup, catalog: S[]): S[] {
  const categories = SKILL_GROUP_CATEGORIES[group];
  return catalog
    .filter(
      (s) =>
        categories.includes(s.category ?? '') &&
        s.visible !== false &&
        s.lockedForPlayer !== true &&
        !EXCLUDED_FROM_GROUPS.includes(s.name)
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/**
 * Sostituisce ogni slot con le sue opzioni effettive. Le opzioni esplicite
 * possono arrivare popolate o come ObjectId (in quel caso si cercano nel catalogo).
 */
export function resolveSlots<S extends SlotSkill>(
  slots: RawSlot[] | undefined,
  catalog: S[]
): ResolvedSlot<S>[] {
  const byId = new Map(catalog.map((s) => [idOf(s), s]));

  return (slots ?? []).map((slot) => {
    if (isSkillGroup(slot.group)) {
      return { group: slot.group, options: skillsOfGroup(slot.group, catalog) };
    }
    const options = (slot.options ?? [])
      .map((opt) => {
        if (opt && typeof opt === 'object' && 'name' in opt) return opt as S;
        return byId.get(idOf(opt));
      })
      .filter((s): s is S => Boolean(s));
    return { options };
  });
}

export function isChoiceSlot(slot: ResolvedSlot): boolean {
  return Boolean(slot.group) || slot.options.length > 1;
}

function readChoice(choices: SlotChoices, slotIndex: number): string | undefined {
  if (!choices) return undefined;
  const key = String(slotIndex);
  const value = choices instanceof Map ? choices.get(key) : choices[key];
  return value ? String(value) : undefined;
}

/**
 * Assegna un'abilità a ogni slot. Le fisse prenotano per prime, poi le scelte
 * in ordine di slot: una scelta fuori elenco o già usata non vale.
 */
export function assignSlots<S extends SlotSkill>(
  slots: ResolvedSlot<S>[],
  choices: SlotChoices
): SlotAssignment<S> {
  const assigned: Array<S | null> = slots.map(() => null);
  const problems: SlotAssignment<S>['problems'] = [];
  const taken = new Set<string>();

  slots.forEach((slot, i) => {
    const only = slot.options[0];
    if (!isChoiceSlot(slot) && only) {
      assigned[i] = only;
      taken.add(idOf(only));
    }
  });

  slots.forEach((slot, slotIndex) => {
    if (!isChoiceSlot(slot)) return;
    const choice = readChoice(choices, slotIndex);
    if (!choice) {
      problems.push({ slotIndex, problem: 'missing' });
      return;
    }
    const skill = slot.options.find((o) => idOf(o) === choice);
    if (!skill) {
      problems.push({ slotIndex, problem: 'invalid' });
      return;
    }
    if (taken.has(choice)) {
      problems.push({ slotIndex, problem: 'duplicate' });
      return;
    }
    assigned[slotIndex] = skill;
    taken.add(choice);
  });

  return { assigned, problems };
}

/** Forma accettabile delle scelte inviate dal client: { "indice slot": "skillId" } */
export function sanitizeSlotChoices(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  return Object.fromEntries(
    Object.entries(input as Record<string, unknown>).filter(
      (entry): entry is [string, string] =>
        /^\d{1,2}$/.test(entry[0]) && typeof entry[1] === 'string' && /^[0-9a-f]{24}$/i.test(entry[1])
    )
  );
}

// ============================================================
// Ricalcolo autorevole dei punteggi
// ============================================================

export interface BreakdownLike {
  total?: number;
  base?: number;
  requiredBonus?: number;
  manualPoints?: number;
  occupationBonus?: number;
  category?: string;
}

export interface DynamicSkillLike {
  skillName: string;
  basedOnTemplate: string;
  isPrimary?: boolean;
  value: number;
  base?: number;
  requiredBonus?: number;
  manualPoints?: number;
  occupationBonus?: number;
}

export interface RecalculationInput {
  /** Chiave = skillId oppure nome di una specializzazione */
  skills: Record<string, BreakdownLike | number>;
  dynamicSkills: DynamicSkillLike[];
  catalog: SlotSkill[];
  /** Abilità che occupano gli slot (fisse + scelte) */
  assigned: SlotSkill[];
  /** skillId -> punti bonus dell'esperienza pregressa */
  bonuses: Map<string, number>;
  requiredMinimum: number;
  resolveBase: (baseValue: string | number | undefined) => number;
}

/**
 * Base, bonus requisito e bonus professione NON si prendono dal client: si
 * ricalcolano dall'esperienza pregressa. Del giocatore restano solo i
 * manualPoints.
 */
export function recalculateOccupationSkills(input: RecalculationInput): {
  skills: Record<string, BreakdownLike | number>;
  dynamicSkills: DynamicSkillLike[];
} {
  const { catalog, assigned, bonuses, requiredMinimum, resolveBase } = input;
  const byId = new Map(catalog.map((s) => [idOf(s), s]));
  const byName = new Map(catalog.map((s) => [s.name, s]));
  const requiredIds = new Set(assigned.map(idOf));

  const build = (
    current: BreakdownLike | number | undefined,
    base: number,
    requiredBonus: number,
    occupationBonus: number
  ): BreakdownLike => {
    const object = typeof current === 'object' && current !== null ? current : undefined;
    const manualPoints = object
      ? Math.max(0, Number(object.manualPoints) || 0)
      : Math.max(0, (Number(current) || base) - base);
    return {
      ...(object?.category ? { category: object.category } : {}),
      base,
      requiredBonus,
      manualPoints,
      occupationBonus,
      total: base + requiredBonus + manualPoints + occupationBonus,
    };
  };

  const skills: Record<string, BreakdownLike | number> = { ...input.skills };

  // Abilità richieste o bonus che il client non ha inviato: vanno create
  for (const id of [...requiredIds, ...bonuses.keys()]) {
    if (!(id in skills) && byId.get(id) && !byId.get(id)!.isPlaceholder) {
      skills[id] = {};
    }
  }

  for (const [key, current] of Object.entries(skills)) {
    const skill = byId.get(key);
    if (!skill) continue; // specializzazioni: gestite sotto
    const base = resolveBase(skill.baseValue);
    const requiredBonus =
      requiredIds.has(key) && !skill.isPlaceholder ? Math.max(0, requiredMinimum - base) : 0;
    skills[key] = build(current, base, requiredBonus, bonuses.get(key) ?? 0);
  }

  const primaryTaken = new Set<string>();
  const dynamicSkills = input.dynamicSkills.map((entry) => {
    const template = byName.get(entry.basedOnTemplate);
    const isPrimary = entry.isPrimary === true && !primaryTaken.has(entry.basedOnTemplate);
    if (isPrimary) primaryTaken.add(entry.basedOnTemplate);

    const templateId = template ? idOf(template) : '';
    const base = template ? resolveBase(template.baseValue) : 0;
    const requiredBonus =
      isPrimary && requiredIds.has(templateId) ? Math.max(0, requiredMinimum - base) : 0;
    const occupationBonus = isPrimary ? bonuses.get(templateId) ?? 0 : 0;
    const manualPoints = Math.max(0, Number(entry.manualPoints) || 0);
    const value = base + requiredBonus + manualPoints + occupationBonus;

    if (entry.skillName in skills) {
      skills[entry.skillName] = { base, requiredBonus, manualPoints, occupationBonus, total: value };
    }

    return {
      skillName: entry.skillName,
      basedOnTemplate: entry.basedOnTemplate,
      isPrimary,
      value,
      base,
      requiredBonus,
      manualPoints,
      occupationBonus,
    };
  });

  return { skills, dynamicSkills };
}
