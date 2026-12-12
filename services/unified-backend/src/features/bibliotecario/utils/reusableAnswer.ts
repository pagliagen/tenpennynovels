import type { IQuestionSource, QuestionRoute, QuestionStatus } from '../models/LibrarianQuestion';

export interface ReusableEntry {
  status: QuestionStatus;
  route: QuestionRoute;
  answer: string;
  correctedAnswer?: string | undefined;
  sources: IQuestionSource[];
  /** Quante sezioni sono collegate a mano (il testo si risolve a parte, al momento di servire). */
  linkedCount: number;
}

export type ReusableDecision =
  /** Si serve questo testo. `storedSources` sono le fonti della risposta generata, usate solo se non ci sono sezioni collegate. */
  | { kind: 'answer'; answer: string; storedSources: IQuestionSource[] }
  /** Niente testo pronto: le sezioni collegate diventano il contesto del modello. */
  | { kind: 'context' };

/**
 * Cosa fare quando un lettore rifà una domanda già valutata (null → si risponde come sempre).
 *
 *  - da valutare: mai;
 *  - la risposta scritta a mano vince, sia che la voce sia valida sia non valida (era la correzione); le fonti della
 *    risposta generata non le accompagnano (parlavano di un altro testo), le sezioni collegate sì;
 *  - con sezioni collegate e senza risposta scritta il modello risponde partendo da quelle (`context`), **qualunque sia
 *    lo stato**: collegare una sezione significa «la risposta sta qui». Valida o non valida non conta, e la risposta
 *    generata in precedenza (magari «non lo so») non la scavalca: premere «Valida» su un «non lo so» con la sezione
 *    giusta collegata la bloccava invece di usarla;
 *  - una voce valida senza sezioni collegate conferma la risposta generata, con le sue fonti;
 *  - altrimenti niente: «non valida» da sola non cambia ciò che vede il lettore.
 */
export function pickReusableAnswer(entry: ReusableEntry): ReusableDecision | null {
  if (entry.status === 'pending') return null;
  const corrected = entry.correctedAnswer?.trim();
  if (corrected) return { kind: 'answer', answer: corrected, storedSources: [] };
  if (entry.linkedCount > 0) return { kind: 'context' };
  if (entry.status === 'valid' && entry.answer.trim()) return { kind: 'answer', answer: entry.answer, storedSources: entry.sources };
  return null;
}
