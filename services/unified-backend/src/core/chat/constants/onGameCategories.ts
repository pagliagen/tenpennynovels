/**
 * Tipologie della Posta ON. Sorgente unica: modello, controller, validazione,
 * gestionale e gioco (`apps/game/src/components/messages/icons.tsx`) la rispecchiano.
 *
 * - posta, telefonata, oggetto: conversazione fra DUE personaggi (una per coppia e tipologia)
 * - evento: ogni evento è una conversazione a sé, con titolo e da 2 a MAX_EVENT_PARTICIPANTS persone
 */
export const ON_GAME_CATEGORIES = ['posta', 'telefonata', 'evento', 'oggetto'] as const;
export type OnGameCategory = (typeof ON_GAME_CATEGORIES)[number];

export const PAIR_CATEGORIES: readonly OnGameCategory[] = ['posta', 'telefonata', 'oggetto'];
export const MAX_EVENT_PARTICIPANTS = 8;

export const MESSAGE_MAX_LENGTH = 10000;
export const SUBJECT_MAX_LENGTH = 200;
export const TITLE_MAX_LENGTH = 100;

export function isOnGameCategory(value: unknown): value is OnGameCategory {
  return typeof value === 'string' && (ON_GAME_CATEGORIES as readonly string[]).includes(value);
}

/** Chiave stabile di una coppia, indipendente dall'ordine (A↔B = B↔A) */
export function pairKeyOf(a: { toString(): string }, b: { toString(): string }): string {
  const [x, y] = [a.toString(), b.toString()].sort((p, q) => p.localeCompare(q));
  return `${x}:${y}`;
}
