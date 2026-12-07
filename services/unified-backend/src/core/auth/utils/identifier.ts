import normalizeEmail from 'validator/lib/normalizeEmail';
import { validationConfig } from '../../../config/runtime/validation';

/**
 * Forme sotto cui un indirizzo può essere salvato. La registrazione lo normalizza
 * (per Gmail toglie i punti), account creati per altre vie no: si cercano entrambe.
 */
export function emailCandidates(email: string): string[] {
  const typed = email.trim().toLowerCase();
  const normalized = normalizeEmail(typed, validationConfig.normalizeEmail);
  return normalized && normalized !== typed ? [typed, normalized] : [typed];
}

/** Filtro utente per un campo "nome utente o email". Gli username non contengono "@". */
export function identifierFilter(identifier: string) {
  const value = identifier.trim().toLowerCase();
  return value.includes('@')
    ? { email: { $in: emailCandidates(value) } }
    : { username: value };
}
