/**
 * Chi può vedere e toccare i ticket di un reparto (gestionale).
 * Una sola regola, fail-closed: senza ruoli non si accede (prima il controllo di `getTicketDetails` si
 * saltava se `characterRoles` mancava, e chiusura/assegnazione/messaggi/priorità non controllavano nulla).
 */
export const DEPARTMENT_ROLES_MAPPING = {
  master: ['master', 'amministratore'],
  technical: ['amministratore'],
  moderation: ['moderatore', 'amministratore'],
  administration: ['master', 'moderatore', 'amministratore'],
  general: ['master', 'moderatore', 'amministratore']
} as const;

type Department = keyof typeof DEPARTMENT_ROLES_MAPPING;

export interface TicketStaff {
  isGestore?: boolean;
  characterRoles?: string[];
}

export function canAccessDepartment(user: TicketStaff | undefined, department: string): boolean {
  if (!user) return false;
  if (user.isGestore) return true;
  const required = DEPARTMENT_ROLES_MAPPING[department as Department];
  if (!required) return false;
  const roles = user.characterRoles ?? [];
  return required.some((role) => roles.includes(role));
}

/** Reparti visibili a questo utente (per limitare gli elenchi). */
export function accessibleDepartments(user: TicketStaff | undefined): Department[] {
  return (Object.keys(DEPARTMENT_ROLES_MAPPING) as Department[]).filter((d) => canAccessDepartment(user, d));
}
