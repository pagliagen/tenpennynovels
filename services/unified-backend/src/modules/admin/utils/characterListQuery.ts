/**
 * Parametri della lista personaggi (`GET /admin/characters`), interpretati in un solo punto.
 *
 * Il frontend manda `search`, `sortBy`/`sortOrder`, `status`, `characterType`, `socialClass`:
 * fino al 2026-12-19 il controller li ignorava quasi tutti (ordinava sempre per data di creazione,
 * la ricerca era sulla sola pagina caricata, «Rifiutati/Attivi/Inattivi» non filtravano nulla).
 * Qui un parametro non riconosciuto si scarta, mai si inventa un filtro: la whitelist è la difesa
 * contro un `sortBy` o uno `status` arbitrari che finirebbero nella query Mongo.
 */

import { ALL_SOCIAL_CLASSES, type SocialClass } from '@shared/types/socialClass';

export const CHARACTER_STATUSES = ['draft', 'pending', 'approved'] as const;
export type CharacterStatus = (typeof CHARACTER_STATUSES)[number];

export const CHARACTER_TYPES = ['pg_principale', 'pg_master', 'png'] as const;
export type CharacterType = (typeof CHARACTER_TYPES)[number];

export const MAX_SEARCH_LENGTH = 80;
export const MAX_SEARCH_TOKENS = 4;
export const MAX_PAGE_SIZE = 100;

/** Chiavi di ordinamento che il frontend può chiedere → campo del documento (`name` = nome + cognome). */
const SORT_FIELDS: Record<string, string> = {
  fullName: 'name',
  name: 'name',
  surname: 'surname',
  age: 'age',
  status: 'playerStatus',
  playerStatus: 'playerStatus',
  'metadata.createdAt': 'createdAt',
  'metadata.submittedAt': 'submittedAt',
  'metadata.approvedAt': 'approvedAt',
  'metadata.rejectedAt': 'rejectedAt'
};

export function isCharacterStatus(value: unknown): value is CharacterStatus {
  return typeof value === 'string' && (CHARACTER_STATUSES as readonly string[]).includes(value);
}

export function isCharacterType(value: unknown): value is CharacterType {
  return typeof value === 'string' && (CHARACTER_TYPES as readonly string[]).includes(value);
}

export function isSocialClass(value: unknown): value is SocialClass {
  return typeof value === 'string' && (ALL_SOCIAL_CLASSES as string[]).includes(value);
}

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** «Tibbi  Hawthorne» → ['Tibbi', 'Hawthorne']: ogni parola deve comparire in nome, cognome o utente. */
export function searchTokens(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_SEARCH_TOKENS);
}

/** Ordine richiesto, con `_id` a spareggio (senza, le pagine di pari valore possono ripetere o perdere righe). */
export function resolveSort(sortBy: unknown, sortOrder: unknown): Record<string, 1 | -1> {
  const field = typeof sortBy === 'string' ? SORT_FIELDS[sortBy] : undefined;
  if (!field) return { createdAt: -1, _id: -1 };
  const direction: 1 | -1 = sortOrder === 'asc' ? 1 : -1;
  if (field === 'name') return { name: direction, surname: direction, _id: 1 };
  return { [field]: direction, _id: 1 };
}

export function parsePagination(page: unknown, pageSize: unknown): { page: number; pageSize: number; skip: number } {
  const p = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(String(pageSize), 10) || 25));
  return { page: p, pageSize: size, skip: (p - 1) * size };
}
