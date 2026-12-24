import { randomUUID } from 'node:crypto';
import type { BotPromise, Heard } from '../psyche/types';
import { cluesOf, voicesOf, type Reading } from './read';
import type { Commitment } from './remember';
import { withoutNames } from '../psyche/promises';

const MAX_CLUES = 20;
const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface LearnInput {
  botId: string;
  playerId: string;
  playerName: string;
  knownAs?: string;
  playerText: string;
  /** Gli impegni aperti nello stesso ordine in cui sono stati mostrati alla lettura. */
  listed: BotPromise[];
  known: Heard[];
  reading: Reading;
  commitments: Commitment[];
  now: Date;
}

/**
 * Cosa resta della battuta, deciso dal codice sui campi già classificati (mai sul testo): voci solo su altri o sul mondo e mai
 * riservate; indizi solo se il discorso tocca UN impegno di un altro; promessa solo se la risposta ne contiene una.
 */
export function learn(input: LearnInput): { promises: BotPromise[]; heard: Heard[] } {
  const { botId, playerId, playerName, knownAs, playerText, listed, known, reading, commitments, now } = input;
  const changed = new Map<string, BotPromise>();
  for (const c of commitments.slice(0, 1)) {
    if (listed.some((p) => p.playerId === playerId && norm(p.about) === norm(c.about))) continue;
    const id = randomUUID();
    // Il nome di chi ha chiesto non entra mai nel testo dell'impegno: da lì finirebbe in una battuta rivolta a un altro.
    changed.set(id, { id, botId, playerId, playerName, ...(knownAs ? { knownAs } : {}), about: withoutNames(c.about, [knownAs, playerName], 'quella persona'), asked: playerText.trim().slice(0, 400), clues: [], createdAt: now });
  }
  const heard: Heard[] = [];
  const voices = voicesOf(reading);
  const target = cluesOf(reading);
  const promise = target ? listed[target.promise - 1] : undefined;
  for (const v of voices) {
    const quote = v.quote.slice(0, 300);
    if (promise && promise.playerId !== playerId && target?.items.includes(v)) {
      const current = changed.get(promise.id) ?? promise;
      if (!current.clues.some((k) => norm(k.quote) === norm(quote))) {
        changed.set(promise.id, { ...current, clues: [...current.clues, { fromId: playerId, fromName: playerName, ...(knownAs ? { knownAs } : {}), quote, at: now }].slice(-MAX_CLUES) });
      }
    }
    if ([...known, ...heard].some((h) => norm(h.quote) === norm(quote))) continue;
    heard.push({ id: randomUUID(), botId, fromId: playerId, fromName: playerName, ...(knownAs ? { knownAs } : {}), quote, at: now });
  }
  return { promises: [...changed.values()], heard };
}
