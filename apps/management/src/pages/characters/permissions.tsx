/**
 * Character Permissions Page
 *
 * Ruoli (`gameplayRoles`) e override di permesso (gioco: `characterPermissions`, pannello:
 * `adminPermissions`) di un personaggio. I permessi mostrati sono quelli veri del backend
 * (`GET /admin/characters/permissions-catalog`): fino al 2026-12-19 la pagina teneva un elenco scritto
 * a mano con nomi che il backend non conosce, salvava i ruoli in un campo che ignorava e metteva i permessi
 * del pannello nel campo del gioco, e diceva comunque «aggiornato con successo».
 */

import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { ConfigurableDataTable } from '@/components/shared/ConfigurableDataTable';
import { SidePanel } from '@/components/shared/SidePanel';
import { PermissionsEditor } from '@/components/characters/PermissionsEditor';
import { useTableConfig } from '@/hooks/useTableConfig';
import { useTableFilters } from '@/hooks/useTableFilters';
import { useCharacters, usePermissionsCatalog, useUpdateCharacter } from '@/hooks/api/useCharacters';
import { useNotificationStore } from '@/store/notificationStore';
import { usePermissionsStore } from '@/store/permissionsStore';
import { useURLFilter } from '@/hooks/useURLFilter';
import { clearFilterHash } from '@/lib/utils/urlFilters';
import { splitObsolete } from '@/lib/permissions/overrides';
import type { Character, CharacterListParams, GameplayRole } from '@/types/api/Character';
import styles from '@/styles/pages/CharacterList.module.scss';

export default function CharacterPermissions() {
  const isRequesterGestore = usePermissionsStore((s) => s.isGestore);

  // State
  const { filters, params, setParams, handleFilterChange, handleSearchChange } = useTableFilters<CharacterListParams>({
    page: 1,
    pageSize: 25,
    sortBy: 'fullName',
    sortOrder: 'asc'
  });
  const [currentCharacter, setCurrentCharacter] = useState<Character | null>(null);

  // Form: copia di lavoro del personaggio aperto
  const [roles, setRoles] = useState<GameplayRole[]>([]);
  const [isGestore, setIsGestore] = useState(false);
  const [gameOverrides, setGameOverrides] = useState<string[]>([]);
  const [adminOverrides, setAdminOverrides] = useState<string[]>([]);
  const [obsoleteGame, setObsoleteGame] = useState<string[]>([]);
  const [obsoleteAdmin, setObsoleteAdmin] = useState<string[]>([]);

  // Hooks
  const urlFilter = useURLFilter<{ userId?: string }>();
  const filteredParams = useMemo(
    () => (urlFilter?.userId ? { ...params, userId: urlFilter.userId } : params),
    [params, urlFilter]
  );

  const { data, isLoading, error, refetch } = useCharacters(filteredParams);
  const catalogQuery = usePermissionsCatalog();
  const tableConfig = useTableConfig('character-permissions');
  const updateCharacter = useUpdateCharacter();
  const addNotification = useNotificationStore(state => state.addNotification);

  const visibleColumns = useMemo(() => {
    if (!tableConfig.config) return [];
    return tableConfig.config.columns.filter(col => tableConfig.columnVisibility[col.key] !== false);
  }, [tableConfig.config, tableConfig.columnVisibility]);

  const catalog = catalogQuery.data;

  const openEditor = (character: Character) => {
    if (!catalog) {
      addNotification({ type: 'error', message: 'Elenco dei permessi non disponibile: riprova tra un attimo.' });
      return;
    }
    const game = splitObsolete(character.characterPermissions ?? [], new Set(catalog.game), true);
    const admin = splitObsolete(character.adminPermissions ?? [], new Set(catalog.admin));
    setCurrentCharacter(character);
    setRoles(character.gameplayRoles?.length ? character.gameplayRoles : ['player']);
    setIsGestore(character.isGestore || false);
    setGameOverrides(game.valid);
    setObsoleteGame(game.obsolete);
    setAdminOverrides(admin.valid);
    setObsoleteAdmin(admin.obsolete);
  };

  const closeEditor = () => setCurrentCharacter(null);

  const handleAction = (action: string, character: Character) => {
    if (action === 'edit-permissions') openEditor(character);
  };

  const handleSave = async () => {
    if (!currentCharacter) return;
    try {
      await updateCharacter.mutateAsync({
        id: currentCharacter._id,
        data: {
          isGestore,
          gameplayRoles: roles.length > 0 ? roles : ['player'],
          characterPermissions: gameOverrides,
          adminPermissions: adminOverrides
        }
      });
      addNotification({ type: 'success', message: `Permessi di ${currentCharacter.fullName} aggiornati` });
      closeEditor();
    } catch (saveError) {
      addNotification({
        type: 'error',
        message: saveError instanceof Error ? saveError.message : 'Errore nell\'aggiornamento dei permessi'
      });
    }
  };

  if (error) {
    return (
      <ManagementLayout>
        <div className={styles.errorContainer}>
          <h2>Errore nel caricamento personaggi</h2>
          <p>{error instanceof Error ? error.message : 'Errore sconosciuto'}</p>
          <button onClick={() => refetch()}>Riprova</button>
        </div>
      </ManagementLayout>
    );
  }

  const total = data?.pagination.totalItems ?? 0;

  return (
    <ManagementLayout>
      <Head>
        <title>Permessi personaggi · Ten Penny Novels</title>
      </Head>

      <div className={styles.characterList}>
        <header className={styles.header}>
          <h1>Gestione Permessi Personaggi</h1>
          <p>{total === 1 ? '1 personaggio' : `${total} personaggi`}</p>
        </header>

        {urlFilter?.userId && (
          <div className={styles.filterBadge}>
            <span className={styles.filterLabel}>🔓 Filtrato per utente</span>
            <button
              className={styles.filterRemove}
              onClick={() => {
                clearFilterHash();
                window.location.reload();
              }}
              title="Rimuovi filtro"
              aria-label="Rimuovi il filtro per utente"
            >
              ✕
            </button>
          </div>
        )}

        <ConfigurableDataTable<Character>
          tableName="character-permissions"
          data={data?.list ?? []}
          loading={isLoading || tableConfig.loading}
          onAction={handleAction}
          onSearchChange={handleSearchChange}
          pagination={{
            page: params.page,
            pageSize: params.pageSize,
            total,
            onPageChange: (page) => setParams(prev => ({ ...prev, page })),
            onPageSizeChange: (pageSize) => setParams(prev => ({ ...prev, pageSize, page: 1 }))
          }}
          sortBy={params.sortBy}
          sortOrder={params.sortOrder}
          onSortChange={(sortBy, sortOrder) => setParams(prev => ({ ...prev, sortBy, sortOrder, page: 1 }))}
          filters={filters}
          onFilterChange={handleFilterChange}
          externalConfig={tableConfig.config ? {
            config: tableConfig.config,
            visibleColumns,
            getNestedValue: tableConfig.getNestedValue,
            resolveConditionalValue: tableConfig.resolveConditionalValue
          } : undefined}
        />

        {currentCharacter && catalog && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Permessi di ${currentCharacter.fullName}`,
              subtitle: 'Ruoli e permessi: salvando si applicano subito',
              width: 'large',
              fields: [],
              actions: [
                { key: 'save', label: 'Salva', type: 'primary', loading: updateCharacter.isPending },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{}}
            customContent={
              <PermissionsEditor
                catalog={catalog}
                characterName={currentCharacter.fullName}
                playerStatus={currentCharacter.playerStatus}
                roles={roles}
                onRolesChange={setRoles}
                isGestore={isGestore}
                onGestoreChange={setIsGestore}
                canChangeGestore={isRequesterGestore}
                gameOverrides={gameOverrides}
                onGameOverridesChange={setGameOverrides}
                obsoleteGame={obsoleteGame}
                adminOverrides={adminOverrides}
                onAdminOverridesChange={setAdminOverrides}
                obsoleteAdmin={obsoleteAdmin}
              />
            }
            onAction={(action) => {
              if (action === 'save') void handleSave();
              else if (action === 'cancel') closeEditor();
            }}
            onClose={closeEditor}
          />
        )}
      </div>
    </ManagementLayout>
  );
}
