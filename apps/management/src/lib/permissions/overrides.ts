/**
 * Override di permesso sul personaggio, lato pannello.
 *
 * Stesso formato del backend (`hasGamePermission`, `hasAdminPermission`): `perm` concede,
 * `-perm` nega. Qui solo logica pura (nessun JSX), così si prova con jest.
 */

export type OverrideState = 'auto' | 'grant' | 'deny';

/** Cosa succede davvero a un permesso, per mostrarlo a parole (mai solo a colori). */
export type EffectiveAccess = 'gestore' | 'denied' | 'granted' | 'role' | 'none';

export const GAME_WILDCARD = 'game:*';

export function getOverrideState(overrides: readonly string[], permission: string): OverrideState {
  if (overrides.includes(`-${permission}`)) return 'deny';
  if (overrides.includes(permission)) return 'grant';
  return 'auto';
}

/** Toglie ogni voce del permesso (concessa o negata) e vi rimette solo quella richiesta. */
export function setOverrideState(overrides: readonly string[], permission: string, state: OverrideState): string[] {
  const rest = overrides.filter(value => value !== permission && value !== `-${permission}`);
  if (state === 'grant') return [...rest, permission];
  if (state === 'deny') return [...rest, `-${permission}`];
  return rest;
}

export function effectiveAccess(options: {
  permission: string;
  roleGrants: ReadonlySet<string>;
  overrides: readonly string[];
  isGestore: boolean;
}): EffectiveAccess {
  const { permission, roleGrants, overrides, isGestore } = options;
  if (isGestore) return 'gestore';
  const state = getOverrideState(overrides, permission);
  if (state === 'deny') return 'denied';
  if (state === 'grant') return 'granted';
  return roleGrants.has(permission) ? 'role' : 'none';
}

export const ACCESS_LABELS: Record<EffectiveAccess, string> = {
  gestore: 'Sì · Gestore',
  denied: 'No · negato',
  granted: 'Sì · concesso',
  role: 'Sì · dal ruolo',
  none: 'No'
};

/**
 * Separa gli override validi da quelli che il backend non riconosce (nomi vecchi del pannello
 * come `chat.send`): quelli non vengono mostrati e si perdono al salvataggio, quindi si dice quali.
 */
export function splitObsolete(
  overrides: readonly string[],
  known: ReadonlySet<string>,
  allowWildcard = false
): { valid: string[]; obsolete: string[] } {
  const valid: string[] = [];
  const obsolete: string[] = [];
  for (const value of overrides) {
    const base = value.startsWith('-') ? value.slice(1) : value;
    if (known.has(base) || (allowWildcard && base === GAME_WILDCARD)) valid.push(value);
    else obsolete.push(value);
  }
  return { valid, obsolete };
}

/** `game:chat:send` → «chat»; `characters.detail.read` → «characters». */
export function sectionOf(permission: string): string {
  if (permission.startsWith('game:')) return permission.split(':')[1] ?? 'altro';
  return permission.split('.')[0] ?? 'altro';
}

export function groupBySection(permissions: readonly string[]): Array<{ section: string; items: string[] }> {
  const groups = new Map<string, string[]>();
  for (const permission of permissions) {
    const section = sectionOf(permission);
    groups.set(section, [...(groups.get(section) ?? []), permission]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([section, items]) => ({ section, items: [...items].sort((a, b) => a.localeCompare(b)) }));
}
