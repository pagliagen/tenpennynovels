/**
 * Correzioni del master sulla scheda: cosa accetta ogni blocco e come diventa
 * una scrittura. Chi può farle lo decidono le capabilities (access.ts).
 */
import { z } from 'zod';

import { SKILL_CAP, skillTotal, type SkillBreakdownLike } from './skillSpend';

const text = (max: number) => z.string().trim().max(max, `Testo troppo lungo (massimo ${max} caratteri)`);
const optionalAge = z.union([z.literal(''), z.coerce.number().int('Età non valida').min(0, 'Età non valida').max(150, 'Età non valida')]);

/** Tutti i campi sono facoltativi: il client manda solo quelli cambiati; stringa vuota = cancella */
export const anagraphicSchema = z.object({
  firstName: text(50).min(1, 'Il nome è obbligatorio'),
  surname: text(50),
  apparentAge: optionalAge,
  currentOccupation: text(100),
  height: text(20),
  weight: text(20),
  eyeColor: text(50),
  hairColor: text(50),
  visibleMarks: text(500)
}).partial().strict();

const background = z.object({
  briefHistory: text(5000),
  significantEvents: text(5000),
  importantRelationships: text(5000),
  personality: text(5000),
  ideology: text(5000),
  significantPlaces: text(5000),
  goalsAndMotivations: text(5000),
  fearsAndPhobias: text(5000),
  secrets: text(5000)
}).partial().strict();

export const privateSchema = z.object({
  age: optionalAge,
  birthDate: z.union([z.literal(''), z.string().trim().regex(/^\d{1,2}\/\d{1,2}\/\d{4}$/, 'Data di nascita: usa gg/mm/aaaa')]),
  birthPlace: text(50),
  maritalStatus: text(50),
  educationTitle: text(100),
  criminalRecord: text(500),
  pathologies: text(500),
  hiddenMarks: text(500),
  privateDescription: text(5000),
  background
}).partial().strict();

export interface FieldUpdate {
  $set: Record<string, unknown>;
  $unset: Record<string, 1>;
}

export function toFieldUpdate(input: Record<string, unknown>, prefix = ''): FieldUpdate {
  const update: FieldUpdate = { $set: {}, $unset: {} };
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    const path = prefix + key;
    if (value && typeof value === 'object') {
      const nested = toFieldUpdate(value as Record<string, unknown>, `${path}.`);
      Object.assign(update.$set, nested.$set);
      Object.assign(update.$unset, nested.$unset);
    } else if (value === '') update.$unset[path] = 1;
    else update.$set[path] = value;
  }
  return update;
}

export const STAT_KEYS = ['strength', 'constitution', 'size', 'intelligence', 'dexterity', 'power', 'appearance', 'education'] as const;
const stat = z.number({ error: 'Statistica non valida' }).int('Le statistiche sono numeri interi').min(1, 'Minimo 1').max(SKILL_CAP, `Massimo ${SKILL_CAP}`);

export const statsSchema = z.object({
  stats: z.object(Object.fromEntries(STAT_KEYS.map((key) => [key, stat])) as Record<(typeof STAT_KEYS)[number], typeof stat>).partial().strict(),
  currentHP: z.number().int('PV non validi').min(-20, 'PV troppo bassi'),
  sanity: z.number().int('SAN non valida').min(0, 'SAN non valida').max(SKILL_CAP, `SAN massima ${SKILL_CAP}`),
  bonusDamage: text(12).min(1, 'BD obbligatorio')
}).partial().strict();

export interface StatsSource {
  stats: Record<string, number>;
  derived: Record<string, unknown>;
  combat?: { currentHP?: number; maxHP?: number };
}

/** Derivate ricalcolate dalle statistiche nuove; SAN è uno stato di gioco e non si ricalcola */
const RECALCULATED = ['ideaRoll', 'luckRoll', 'knowledge', 'hitPoints', 'magicPoints', 'movementRate', 'bonusDamage', 'build'];

export function planStats(
  current: StatsSource,
  input: z.infer<typeof statsSchema>,
  derive: (stats: Record<string, number>) => Record<string, unknown>
): { set: Record<string, unknown> } | { error: string } {
  const set: Record<string, unknown> = {};
  const oldMax = current.combat?.maxHP ?? Number(current.derived.hitPoints ?? 10);
  const oldHP = current.combat?.currentHP ?? oldMax;
  let maxHP = oldMax;

  const changed = Object.entries(input.stats ?? {}).filter(([key, value]) => value !== undefined && value !== current.stats[key]);
  if (changed.length) {
    const next = { ...current.stats, ...Object.fromEntries(changed) } as Record<string, number>;
    for (const [key, value] of changed) set[`stats.${key}`] = value;
    const derived = derive(next);
    for (const key of RECALCULATED) set[`derived.${key}`] = derived[key];
    maxHP = Number(derived.hitPoints);
  }

  // Senza un valore esplicito le ferite subite restano tali anche se cambia il massimo
  const currentHP = input.currentHP ?? maxHP - (oldMax - oldHP);
  if (currentHP > maxHP) return { error: `I PV non possono superare il massimo (${maxHP})` };
  if (changed.length || input.currentHP !== undefined) {
    set['combat.maxHP'] = maxHP;
    set['combat.currentHP'] = currentHP;
    set['combat.isIncapacitated'] = currentHP <= 0;
    set['combat.isDead'] = currentHP <= -2;
  }

  if (input.sanity !== undefined) set['derived.sanity'] = input.sanity;
  if (input.bonusDamage !== undefined) set['derived.bonusDamage'] = input.bonusDamage;
  return { set };
}

export const experienceSchema = z.object({ profession: text(100), contacts: text(1000) }).partial().strict();

export const skillValueSchema = z.object({
  value: z.number({ error: 'Valore non valido' }).int('Valore non valido').min(0, 'Minimo 0').max(SKILL_CAP, `Massimo ${SKILL_CAP}`)
}).strict();

/** La correzione finisce nei punti manuali: base e bonus restano quelli calcolati */
export function setSkillValue(current: SkillBreakdownLike, value: number): SkillBreakdownLike {
  const fixed = skillTotal({ ...current, manualPoints: 0 });
  const next = { ...current, manualPoints: value - fixed };
  next.total = skillTotal(next);
  return next;
}

const points = z.number({ error: 'Punti non validi' }).int('Punti non validi').min(0, 'Punti non validi').max(10000, 'Punti non validi');
export const progressionSchema = z.object({ available: points, spent: points }).strict();

export const itemEditSchema = z.object({
  name: text(100),
  description: text(1000),
  quantity: z.number({ error: 'Quantità non valida' }).int('Quantità non valida').min(1, 'Minimo 1').max(9999, 'Massimo 9999')
}).partial().strict();
