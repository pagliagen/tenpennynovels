import { escapeRegex } from '@shared/utils/validation';

/**
 * Filtri dell'anagrafe (GET /game/characters/directory).
 * Funzione pura: il controller la usa e il test la copre.
 */

const ACCENTED: Record<string, string> = {
  A: 'AÀÁÂÄ',
  E: 'EÈÉÊË',
  I: 'IÌÍÎÏ',
  O: 'OÒÓÔÖ',
  U: 'UÙÚÛÜ',
};

const MAX_TOKENS = 5;
const MAX_TOKEN_LENGTH = 40;

/** Una sola lettera A-Z, altrimenti nessun filtro */
export function parseInitial(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const letter = raw.trim().toUpperCase();
  return /^[A-Z]$/.test(letter) ? letter : null;
}

/** Parole della ricerca: senza vuoti, limitate in numero e lunghezza */
export function searchTokens(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_TOKENS)
    .map((token) => token.slice(0, MAX_TOKEN_LENGTH));
}

/**
 * Condizioni da mettere in `$and`: la lettera iniziale sul nome del personaggio
 * (senza maiuscole né accenti) e, per ogni parola cercata, una corrispondenza
 * in nome, cognome o prestavolto.
 */
export function directoryConditions(query: { initial?: unknown; search?: unknown }): Record<string, unknown>[] {
  const conditions: Record<string, unknown>[] = [];

  const initial = parseInitial(query.initial);
  if (initial) {
    const variants = ACCENTED[initial] ?? initial;
    const chars = `${variants}${variants.toLowerCase()}`;
    conditions.push({ name: { $regex: `^[${chars}]` } });
  }

  for (const token of searchTokens(query.search)) {
    const regex = { $regex: escapeRegex(token), $options: 'i' };
    conditions.push({ $or: [{ name: regex }, { surname: regex }, { prestavolto: regex }] });
  }

  return conditions;
}
