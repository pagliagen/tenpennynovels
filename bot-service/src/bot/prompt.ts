import type { ChatMessage } from '../shared/ollama';

export interface HistoryLine {
  characterId: string;
  characterName: string;
  content: string;
  /** Tag di posizione del messaggio (es. "Ingresso") e la sua descrizione. */
  position?: string;
  positionDescription?: string;
}

export type { ChatMessage };

/** Lunghezza massima di una battuta. */
export const MAX_REPLY_CHARS = 1200;

/** Quante battute precedenti del bot restano nel prompt: di più e il modello le copia. */
const OWN_LINES_KEPT = 2;

export function trimOwnLines(history: HistoryLine[], botCharacterId: string): HistoryLine[] {
  const ownIndexes = history.flatMap((h, i) => (h.characterId === botCharacterId ? [i] : []));
  const dropped = new Set(ownIndexes.slice(0, Math.max(0, ownIndexes.length - OWN_LINES_KEPT)));
  return history.filter((_, i) => !dropped.has(i));
}

/**
 * Ripulisce l'output del modello. Non accorcia mai a metà frase: se supera il
 * limite di lunghezza taglia all'ultima frase intera (o, in mancanza, all'ultimo
 * spazio). La lunghezza normale si controlla nel prompt, non qui.
 */
export function sanitizeReply(raw: string, botName: string): string {
  let text = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/["“”«»]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const prefix = new RegExp(`^\\*{0,2}${botName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\*{0,2}\\s*[:\\-–]\\s*`, 'i');
  text = text.replace(prefix, '');

  if (text.length <= MAX_REPLY_CHARS) return text;

  const slice = text.slice(0, MAX_REPLY_CHARS);
  const sentenceEnd = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '), slice.lastIndexOf('* '));
  if (sentenceEnd > MAX_REPLY_CHARS / 2) return slice.slice(0, sentenceEnd + 1).trim();
  return slice.slice(0, slice.lastIndexOf(' ')).trim();
}

/**
 * Dove si trova chi parla e cosa implica. Le posizioni "Ingresso" e "Uscita"
 * sono presenti in ogni location: chi è all'Ingresso non è ancora entrato.
 */
export function formatTranscript(history: HistoryLine[]): string {
  return history
    .map((h) => `${h.characterName}${h.position ? ` [${h.position}]` : ''}: ${h.content}`)
    .join('\n');
}

export function situationBlock(history: HistoryLine[]): string[] {
  const last = history.at(-1);
  if (!last?.position) return [];

  const lines = ['', '[Situazione]', `${last.characterName} si trova in: ${last.position}${last.positionDescription ? ` (${last.positionDescription})` : ''}.`];
  if (/ingresso/i.test(last.position)) {
    lines.push('È ancora all\'ingresso, appena arrivato dall\'esterno: accoglilo e invitalo a entrare e ad accomodarsi.');
  } else if (/uscita/i.test(last.position)) {
    lines.push('Sta per andarsene: salutalo, senza trattenerlo.');
  } else {
    lines.push('Rispondi tenendo conto che vi trovate vicini, in quel punto del locale.');
  }
  return lines;
}
