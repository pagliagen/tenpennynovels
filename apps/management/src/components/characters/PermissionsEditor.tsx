/**
 * PermissionsEditor - ruoli e permessi di un personaggio
 *
 * Mostra i permessi VERI del backend (catalogo), non un elenco scritto a mano. Per ogni permesso
 * dice a parole cosa succede («Sì · dal ruolo», «No · negato»…) e permette di lasciarlo al ruolo,
 * concederlo o negarlo. Il colore non è mai l'unica informazione.
 */

import React, { useMemo, useState } from 'react';
import type { GameplayRole, PermissionsCatalog } from '@/types/api/Character';
import {
  ACCESS_LABELS,
  effectiveAccess,
  getOverrideState,
  groupBySection,
  setOverrideState,
  type OverrideState
} from '@/lib/permissions/overrides';
import styles from '@/styles/components/PermissionsEditor.module.scss';

interface OverrideListProps {
  title: string;
  description: string;
  permissions: string[];
  roleGrants: ReadonlySet<string>;
  overrides: string[];
  isGestore: boolean;
  obsolete: string[];
  onChange: (next: string[]) => void;
}

function OverrideList({ title, description, permissions, roleGrants, overrides, isGestore, obsolete, onChange }: OverrideListProps) {
  const [query, setQuery] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);

  const visibleGroups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = permissions.filter(permission => {
      if (needle && !permission.toLowerCase().includes(needle)) return false;
      if (onlyChanged && getOverrideState(overrides, permission) === 'auto') return false;
      return true;
    });
    return groupBySection(filtered);
  }, [permissions, query, onlyChanged, overrides]);

  const changedCount = permissions.filter(permission => getOverrideState(overrides, permission) !== 'auto').length;

  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>{title}</h3>
      <p className={styles.cardHint}>{description}</p>

      {isGestore && (
        <p className={styles.notice} role="note">
          Questo personaggio è <strong>Gestore</strong>: ha tutti i permessi, gli override qui sotto non cambiano nulla finché lo è.
        </p>
      )}
      {obsolete.length > 0 && (
        <p className={styles.notice} role="note">
          {obsolete.length} {obsolete.length === 1 ? 'voce non è più valida' : 'voci non sono più valide'} e verrà rimossa al salvataggio:
          {' '}<code>{obsolete.join(', ')}</code>
        </p>
      )}

      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cerca un permesso…"
          aria-label={`Cerca tra i permessi: ${title}`}
        />
        <label className={styles.inlineCheck}>
          <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
          Solo modificati ({changedCount})
        </label>
      </div>

      {visibleGroups.length === 0 && <p className={styles.empty}>Nessun permesso corrisponde.</p>}

      {visibleGroups.map(group => (
        <details key={group.section} className={styles.group} open={Boolean(query.trim()) || onlyChanged}>
          <summary className={styles.groupTitle}>
            {group.section} <span className={styles.count}>({group.items.length})</span>
          </summary>
          <ul className={styles.rows}>
            {group.items.map(permission => {
              const state = getOverrideState(overrides, permission);
              const access = effectiveAccess({ permission, roleGrants, overrides, isGestore });
              return (
                <li key={permission} className={styles.row}>
                  <code className={styles.code}>{permission}</code>
                  <span className={styles.access} data-access={access}>{ACCESS_LABELS[access]}</span>
                  <select
                    className={styles.select}
                    value={state}
                    disabled={isGestore}
                    aria-label={`Override per ${permission}`}
                    onChange={(e) => onChange(setOverrideState(overrides, permission, e.target.value as OverrideState))}
                  >
                    <option value="auto">Come da ruolo</option>
                    <option value="grant">Concedi</option>
                    <option value="deny">Nega</option>
                  </select>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </section>
  );
}

export interface PermissionsEditorProps {
  catalog: PermissionsCatalog;
  characterName: string;
  playerStatus?: 'draft' | 'pending' | 'approved';
  roles: GameplayRole[];
  onRolesChange: (roles: GameplayRole[]) => void;
  isGestore: boolean;
  onGestoreChange: (value: boolean) => void;
  /** Solo un gestore può dare o togliere il flag Gestore (il backend lo impone). */
  canChangeGestore: boolean;
  gameOverrides: string[];
  onGameOverridesChange: (next: string[]) => void;
  obsoleteGame: string[];
  adminOverrides: string[];
  onAdminOverridesChange: (next: string[]) => void;
  obsoleteAdmin: string[];
}

export function PermissionsEditor({
  catalog,
  characterName,
  playerStatus,
  roles,
  onRolesChange,
  isGestore,
  onGestoreChange,
  canChangeGestore,
  gameOverrides,
  onGameOverridesChange,
  obsoleteGame,
  adminOverrides,
  onAdminOverridesChange,
  obsoleteAdmin
}: PermissionsEditorProps): React.ReactElement {
  // Finché non è approvato, per il gioco vale solo il ruolo base: i ruoli scelti si attivano all'approvazione.
  const effectiveRoles = useMemo<GameplayRole[]>(
    () => (playerStatus === 'approved' ? roles : ['player']),
    [playerStatus, roles]
  );

  const gameRoleGrants = useMemo(
    () => new Set(effectiveRoles.flatMap(role => catalog.gameRoleGrants[role] ?? [])),
    [catalog, effectiveRoles]
  );
  const adminRoleGrants = useMemo(
    () => new Set(roles.flatMap(role => catalog.adminRoleGrants[role] ?? [])),
    [catalog, roles]
  );

  const toggleRole = (role: GameplayRole) => {
    onRolesChange(roles.includes(role) ? roles.filter(r => r !== role) : [...roles, role]);
  };

  return (
    <div className={styles.editor}>
      <section className={styles.card}>
        <h3 className={styles.cardTitle}>Gestore</h3>
        <label className={styles.inlineCheck}>
          <input
            type="checkbox"
            checked={isGestore}
            disabled={!canChangeGestore}
            onChange={(e) => onGestoreChange(e.target.checked)}
          />
          {characterName} è Gestore
        </label>
        <p className={styles.cardHint}>
          Accesso totale a gioco e pannello, senza controlli sui singoli permessi. Si dà solo a chi amministra il sito.
          {!canChangeGestore && ' Solo un gestore può cambiarlo.'}
        </p>
      </section>

      <section className={styles.card}>
        <h3 className={styles.cardTitle}>Ruoli</h3>
        <div className={styles.roleList}>
          {catalog.roles.map(role => (
            <label key={role.value} className={styles.inlineCheck}>
              <input type="checkbox" checked={roles.includes(role.value)} onChange={() => toggleRole(role.value)} />
              {role.label}
            </label>
          ))}
        </div>
        <p className={styles.cardHint}>
          Master e Moderatore includono i permessi del Personaggio. Senza nessun ruolo il personaggio resta Personaggio.
          {playerStatus && playerStatus !== 'approved' && ' Questo personaggio non è approvato: per il gioco vale solo il ruolo Personaggio finché non lo è.'}
        </p>
      </section>

      <OverrideList
        title="Permessi di gioco"
        description="Cosa può fare nel gioco, oltre o al posto di ciò che dà il ruolo."
        permissions={catalog.game}
        roleGrants={gameRoleGrants}
        overrides={gameOverrides}
        isGestore={isGestore}
        obsolete={obsoleteGame}
        onChange={onGameOverridesChange}
      />

      <OverrideList
        title="Permessi del pannello"
        description="Cosa può fare in questo pannello di gestione (serve anche l'accesso al pannello)."
        permissions={catalog.admin}
        roleGrants={adminRoleGrants}
        overrides={adminOverrides}
        isGestore={isGestore}
        obsolete={obsoleteAdmin}
        onChange={onAdminOverridesChange}
      />
    </div>
  );
}
