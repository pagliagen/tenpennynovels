/**
 * Logica pura del campo «totale» delle abilità (Step 4 del wizard).
 *
 * Il campo deve poter ospitare uno stato intermedio (vuoto, «7» mentre si scrive
 * «75») senza sporcare il budget, e riallinearsi a un valore ammesso quando il
 * giocatore esce dal campo.
 */

/** Numero intero da ciò che è scritto nel campo; null se vuoto o non numerico */
export function parseSkillTotal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  return Number.parseInt(trimmed, 10);
}

/** Valore ammesso più vicino: mai sotto il minimo (base + bonus fissi) né sopra il tetto */
export function clampSkillTotal(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Cosa succede quando si esce dal campo: se il testo non è un numero si torna al
 * valore già salvato, altrimenti lo si porta nei limiti.
 */
export function settleSkillTotal(raw: string, current: number, min: number, max: number): number {
  const parsed = parseSkillTotal(raw);
  return clampSkillTotal(parsed ?? current, min, max);
}

/** Punti di professione che una scelta di slot costa: il minimo richiesto meno la base */
export function requiredBonusCost(base: number, requiredMinimum: number): number {
  return Math.max(0, requiredMinimum - base);
}
