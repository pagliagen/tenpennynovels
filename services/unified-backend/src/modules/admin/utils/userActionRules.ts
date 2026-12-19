/**
 * Regole di sicurezza sulle azioni dell'admin sugli utenti, senza dipendenze da Express/Mongo
 * (si provano con node:test).
 */
import { AdminPermissions, hasAdminPermission } from '@config/permissions';

export interface Requester {
  userId?: string;
  isGestore?: boolean;
  gameplayRoles?: string[];
  adminPermissions?: string[];
}

/** Chi può dare o togliere l'accesso al pannello e i ruoli utente: gestore o `manager.manage_user_permissions`. */
export function canManageAccess(requester: Requester | undefined): boolean {
  if (!requester) return false;
  return hasAdminPermission(
    requester.gameplayRoles ?? [],
    requester.adminPermissions ?? [],
    requester.isGestore ?? false,
    AdminPermissions.MANAGER_MANAGE_USER_PERMISSIONS
  );
}

export function isSelf(requesterId: string | undefined, targetId: string): boolean {
  return !!requesterId && requesterId === targetId;
}

/** Data valida e nel futuro (un ban «temporaneo» già scaduto non bannerebbe nessuno). */
export function parseFutureDate(value: unknown, now: Date = new Date()): Date | null {
  if (typeof value !== 'string' && !(value instanceof Date)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getTime() > now.getTime() ? date : null;
}

/** Il payload di `PATCH /admin/users/:id` tocca l'accesso al pannello o i ruoli? */
export function touchesAdminAccess(payload: Record<string, unknown>): boolean {
  return payload.canAccessAdminPanel !== undefined || payload.userRoles !== undefined;
}
