/**
 * Override di permesso salvati sul personaggio (`characterPermissions` per il gioco,
 * `adminPermissions` per il pannello): concessione `perm`, negazione `-perm`.
 *
 * Il pannello li inviava con nomi inventati (`chat.send`, `users.view`) e finivano nel DB senza
 * effetto: i controlli (`hasGamePermission`, `hasAdminPermission`) cercano solo i nomi veri.
 * Qui si rifiuta ciò che non è un permesso reale, così un errore si vede subito invece di restare muto.
 */

export const GAME_WILDCARD = 'game:*';
export const GAMEPLAY_ROLES = ['player', 'master', 'moderatore'] as const;

/** Elementi che non sono un permesso conosciuto (concesso o negato); un non-array è sempre errore. */
export function findUnknownOverrides(values: unknown, known: ReadonlySet<string>, allowWildcard = false): string[] {
  if (!Array.isArray(values)) return ['(non è un elenco)'];
  return values
    .map(value => String(value))
    .filter(value => {
      const base = value.startsWith('-') ? value.slice(1) : value;
      if (allowWildcard && base === GAME_WILDCARD) return false;
      return !known.has(base);
    });
}

export function findUnknownRoles(values: unknown): string[] {
  if (!Array.isArray(values)) return ['(non è un elenco)'];
  return values.map(value => String(value)).filter(value => !(GAMEPLAY_ROLES as readonly string[]).includes(value));
}

/** Toglie i duplicati mantenendo l'ordine; un permesso concesso e negato insieme è un errore da segnalare. */
export function conflictingOverrides(values: readonly string[]): string[] {
  const set = new Set(values);
  return [...set].filter(value => !value.startsWith('-') && set.has(`-${value}`));
}
