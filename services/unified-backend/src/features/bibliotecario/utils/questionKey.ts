import { createHash } from 'node:crypto';

/** Lunghezza massima del testo conservato: una domanda vera è breve, il resto è abuso. */
export const MAX_QUESTION_CHARS = 300;
export const MAX_ANSWER_CHARS = 4000;

/**
 * Forma confrontabile di una domanda: minuscolo, senza accenti né punteggiatura,
 * spazi compressi. "In che anno si ambienta il gioco?" e "in che anno si ambienta il gioco"
 * finiscono nella stessa voce.
 */
export function normalizeQuestion(question: string): string {
  return question
    .slice(0, MAX_QUESTION_CHARS)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function questionKey(normalized: string, scope: string): string {
  return createHash('sha256').update(`${scope}|${normalized}`).digest('hex');
}
