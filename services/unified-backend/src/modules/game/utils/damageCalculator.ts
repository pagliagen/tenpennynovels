/**
 * Calcolo del danno e dei Punti Vita nei confronti.
 *
 * Una formula è una somma di termini: dadi (`1d8`), costanti (`2`) e il bonus
 * al danno del personaggio (`bd`, o `db`). Es. `1d4+2+bd`, `1d8+1d6+3`.
 *
 * @module game/utils/damageCalculator
 */

import { SuccessDegree } from './successDegrees';

/** Restituisce un intero fra 1 e `sides` */
export type DieRoller = (sides: number) => number;

const randomDie: DieRoller = (sides) => Math.floor(Math.random() * sides) + 1;

export interface DiceTerm {
  sign: 1 | -1;
  count: number;
  sides: number;
}

export interface ParsedDamageFormula {
  dice: DiceTerm[];
  modifier: number;
  usesDamageBonus: boolean;
}

const TERM = /([+-]?)(\d+d\d+|\d+|bd|db)/gy;

/** Lancia un errore se la formula contiene qualcosa che non sa leggere: meglio di un danno sbagliato */
export function parseDamageFormula(formula: string): ParsedDamageFormula {
  const compact = formula.replace(/\s+/g, '').toLowerCase();
  const parsed: ParsedDamageFormula = { dice: [], modifier: 0, usesDamageBonus: false };

  TERM.lastIndex = 0;
  let consumed = 0;
  let match: RegExpExecArray | null;
  while ((match = TERM.exec(compact)) !== null) {
    const [whole, operator, value] = match;
    if (consumed > 0 && !operator) break;
    consumed += whole.length;
    const sign = operator === '-' ? -1 : 1;

    if (value === 'bd' || value === 'db') {
      parsed.usesDamageBonus = true;
    } else if (value!.includes('d')) {
      const [count, sides] = value!.split('d').map(Number);
      parsed.dice.push({ sign, count: count!, sides: sides! });
    } else {
      parsed.modifier += sign * Number(value);
    }
  }

  if (!compact || consumed !== compact.length) {
    throw new Error(`Formula di danno non valida: ${formula}`);
  }
  return parsed;
}

function rollTerms(dice: DiceTerm[], roll: DieRoller): { total: number; rolls: number[] } {
  const rolls: number[] = [];
  let total = 0;
  for (const term of dice) {
    for (let i = 0; i < term.count; i++) {
      const value = roll(term.sides);
      rolls.push(value);
      total += term.sign * value;
    }
  }
  return { total, rolls };
}

/** Bonus al danno del personaggio ("+1d4", "-2", "0") tirato in un numero */
export function parseDamageBonus(damageBonus: string, roll: DieRoller = randomDie): number {
  if (!damageBonus || !/\d/.test(damageBonus)) return 0;
  const parsed = parseDamageFormula(damageBonus);
  return rollTerms(parsed.dice, roll).total + parsed.modifier;
}

export interface DamageRollResult {
  total: number;
  rolls: number[];
  formula: string;
  damageBonus: number;
  isCritical: boolean;
}

export interface DamageOptions {
  /** L'arma prevede il bonus anche se la formula non lo nomina (es. archi) */
  applyBonusDamage?: boolean;
  /** Del bonus al danno conta solo la metà */
  halfBonusDamage?: boolean;
  roll?: DieRoller;
}

/**
 * Danno di un colpo andato a segno. Con successo estremo o critico i dadi
 * dell'arma si tirano una seconda volta (non il bonus né le costanti).
 */
export function calculateDamage(
  formula: string,
  characterDamageBonus: string,
  attackSuccessLevel: SuccessDegree,
  options: DamageOptions = {}
): DamageRollResult {
  const roll = options.roll ?? randomDie;
  const parsed = parseDamageFormula(formula);
  const base = rollTerms(parsed.dice, roll);
  let total = base.total + parsed.modifier;

  let damageBonus = 0;
  if (parsed.usesDamageBonus || options.applyBonusDamage) {
    damageBonus = parseDamageBonus(characterDamageBonus, roll);
    if (options.halfBonusDamage) damageBonus = Math.trunc(damageBonus / 2);
    total += damageBonus;
  }

  const isCritical = attackSuccessLevel === 'extreme' || attackSuccessLevel === 'critical';
  if (isCritical) total += rollTerms(parsed.dice, roll).total;

  return { total: Math.max(0, total), rolls: base.rolls, formula, damageBonus, isCritical };
}

/** Stessa soglia delle correzioni del master (core/character/sheet/masterEdit.ts) */
export const DEATH_HP = -2;

/**
 * Danno subìto in un confronto. Si ferma a 0: negli scontri non si muore, sotto
 * zero si scende solo per intervento del master (correzione dalla scheda).
 * Chi è già sotto zero non risale.
 */
export function applyDamage(
  currentHP: number,
  damage: number
): { newHP: number; isDead: boolean; isIncapacitated: boolean } {
  const newHP = Math.max(Math.min(currentHP, 0), currentHP - damage);
  const isDead = newHP <= DEATH_HP;
  return { newHP, isDead, isIncapacitated: newHP <= 0 && !isDead };
}

export interface WeaponProfile {
  name?: string;
  skill: string;
  damageFormula: string;
  applyBonusDamage: boolean;
  halfBonusDamage: boolean;
}

/**
 * Con cosa colpisce chi attacca: l'arma equipaggiata che usa l'abilità
 * dichiarata, altrimenti le mani nude (danno base + bonus al danno).
 */
export function attackProfile(
  equipped: WeaponProfile[],
  attackSkill: string,
  unarmedBaseDamage: number
): Omit<WeaponProfile, 'skill'> {
  const wanted = attackSkill.toLowerCase();
  const weapon = equipped.find((w) => w.skill?.toLowerCase() === wanted);
  if (weapon) return weapon;
  return { damageFormula: `${unarmedBaseDamage}+bd`, applyBonusDamage: true, halfBonusDamage: false };
}
