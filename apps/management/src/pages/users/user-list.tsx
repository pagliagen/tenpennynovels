/**
 * User List Page
 *
 * Pagina gestione utenti con ConfigurableDataTable, SidePanel, e TanStack Query.
 * Max 200 linee per mantenibilità.
 */

import React, { useState, useMemo } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { ConfigurableDataTable } from '@/components/shared/ConfigurableDataTable';
import { SidePanel } from '@/components/shared/SidePanel';
import { ContextMenu, ContextMenuItem } from '@/components/shared/ContextMenu';
import { useConfirm } from '@/hooks/useConfirm';
import { useTableConfig } from '@/hooks/useTableConfig';
import { useTableFilters } from '@/hooks/useTableFilters';
import { useUsers, useUpdateUser, useDeleteUser, useBulkActivateUsers, useBulkDeactivateUsers, useAssignPNG, useAssignMaster } from '@/hooks/api/useUsers';
import { useNotificationStore } from '@/store/notificationStore';
import { usePermissionsStore } from '@/store/permissionsStore';
import { useURLFilter } from '@/hooks/useURLFilter';
import { encodeFilter, clearFilterHash } from '@/lib/utils/urlFilters';
import type { User, UserListParams } from '@/types/api/User';
import styles from '@/styles/pages/UserList.module.scss';

export default function UserList() {
  // State
  const { filters, params, setParams, handleFilterChange, handleSearchChange } = useTableFilters<UserListParams>({
    page: 1,
    pageSize: 25,
    sortBy: 'registrationInfo.registeredAt',
    sortOrder: 'desc'
  });
  const [selectedUsers, setSelectedUsers] = useState<User[]>([]);
  const [activeSidePanel, setActiveSidePanel] = useState<'edit' | 'view' | 'assign-png' | 'assign-master' | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  // Hooks
  const router = useRouter();
  const urlFilter = useURLFilter<{ characterId?: string }>();

  // Apply URL filter to params
  const filteredParams = useMemo(() => {
    if (urlFilter?.characterId) {
      return { ...params, characterId: urlFilter.characterId };
    }
    return params;
  }, [params, urlFilter]);

  const { data, isLoading, error, refetch } = useUsers(filteredParams);
  // Accesso al pannello e ruoli li cambia solo chi ha questo permesso (lo impone anche il backend).
  const canManageAccess = usePermissionsStore((s) => s.hasPermission('manager.manage_user_permissions'));
  const tableConfig = useTableConfig('user-list');
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const bulkActivate = useBulkActivateUsers();
  const bulkDeactivate = useBulkDeactivateUsers();
  const { confirm, ConfirmDialogComponent } = useConfirm();
  const addNotification = useNotificationStore(state => state.addNotification);
  const assignPNG = useAssignPNG();
  const assignMaster = useAssignMaster();

  // Prepare visible columns for ConfigurableDataTable
  const visibleColumns = useMemo(() => {
    if (!tableConfig.config) return [];
    return tableConfig.config.columns.filter(
      col => tableConfig.columnVisibility[col.key] !== false
    );
  }, [tableConfig.config, tableConfig.columnVisibility]);

  /**
   * Build context menu items for user row
   */
  const getMenuItems = (user: User): ContextMenuItem[] => {
    const characterCount = user.characters?.length || 0;
    const hasMaster = user.characters?.some((c) => (c as { characterType?: string }).characterType === 'pg_master');

    return [
      {
        key: 'edit',
        label: 'Modifica',
        icon: '✏️',
        onClick: () => handleAction('edit', user)
      },
      {
        key: 'characters',
        label: `Personaggi (${characterCount})`,
        icon: '🔓',
        onClick: () => {
          const filter = encodeFilter({ userId: user._id });
          router.push(`/characters/character-list#filter=${filter}`);
        },
        disabled: characterCount === 0,
        dividerAfter: true
      },
      {
        key: 'assign-png',
        label: 'Assegna PNG',
        icon: '👤',
        onClick: () => handleAction('assign-png', user)
      },
      {
        key: 'assign-master',
        label: 'Assegna Master',
        icon: '👑',
        onClick: () => handleAction('assign-master', user),
        disabled: hasMaster,
      },
      {
        key: 'delete',
        label: 'Elimina',
        icon: '🗑️',
        variant: 'danger',
        onClick: () => handleAction('delete', user)
      }
    ];
  };

  /**
   * Handler azioni row
   */
  const handleAction = async (action: string, user: User) => {
    try {
      switch (action) {
        case 'edit':
          setCurrentUser(user);
          setActiveSidePanel('edit');
          break;

        case 'assign-png':
          setCurrentUser(user);
          setActiveSidePanel('assign-png');
          break;

        case 'assign-master':
          setCurrentUser(user);
          setActiveSidePanel('assign-master');
          break;

        case 'delete': {
          const confirmed = await confirm({
            title: 'Eliminare l\'utente?',
            message: `${user.username} e i suoi personaggi in bozza vengono archiviati in «Record Cancellati». Se ha personaggi approvati o in attesa l'eliminazione viene rifiutata: gestiscili prima dai personaggi.`,
            confirmLabel: 'Elimina',
            type: 'danger'
          });

          if (confirmed) {
            await deleteUser.mutateAsync(user._id);
            addNotification({ type: 'success', message: `${user.username} eliminato` });
          }
          break;
        }

        default:
          addNotification({ type: 'info', message: `Azione "${action}" non implementata` });
      }
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'esecuzione azione'
      });
    }
  };

  /**
   * Handler SidePanel save
   */
  const handleSidePanelAction = async (action: string, formData: Record<string, unknown>) => {
    if (action === 'save' && currentUser) {
      try {
        // react-hook-form tiene `accountStatus.isActive` sia piatto (valore iniziale) sia annidato (valore modificato): vale l'annidato.
        // Il backend legge `isActive` e `isEmailVerified`.
        // Si invia solo ciò che è cambiato, così chi non può gestire i permessi non fa rifiutare tutto il salvataggio.
        const flat = formData as Record<string, unknown>;
        const nested = (key: 'isActive' | 'isEmailVerified'): unknown =>
          (flat.accountStatus as Record<string, unknown> | undefined)?.[key] ?? flat[`accountStatus.${key}`];
        const next: Record<string, unknown> = {
          displayName: flat.displayName,
          email: flat.email,
          isActive: nested('isActive'),
          isEmailVerified: nested('isEmailVerified')
        };
        if (canManageAccess) next.canAccessAdminPanel = flat.canAccessAdminPanel;
        const current: Record<string, unknown> = {
          displayName: currentUser.displayName,
          email: currentUser.email,
          isActive: currentUser.accountStatus.isActive,
          isEmailVerified: currentUser.accountStatus.isEmailVerified,
          canAccessAdminPanel: currentUser.canAccessAdminPanel
        };
        const changes = Object.fromEntries(
          Object.entries(next).filter(([key, value]) => value !== undefined && value !== current[key])
        );
        if (Object.keys(changes).length === 0) {
          addNotification({ type: 'info', message: 'Nessuna modifica da salvare' });
          setActiveSidePanel(null);
          setCurrentUser(null);
          return;
        }
        await updateUser.mutateAsync({
          id: currentUser._id,
          data: changes
        });

        addNotification({ type: 'success', message: 'Utente aggiornato con successo' });
        setActiveSidePanel(null);
        setCurrentUser(null);
      } catch (error) {
        addNotification({
          type: 'error',
          message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento'
        });
      }
    } else if (action === 'cancel') {
      setActiveSidePanel(null);
      setCurrentUser(null);
    }
  };

  /**
   * Handler pagination
   */
  const handlePageChange = (page: number) => {
    setParams(prev => ({ ...prev, page }));
  };

  const handlePageSizeChange = (pageSize: number) => {
    setParams(prev => ({ ...prev, pageSize, page: 1 }));
  };

  /**
   * Handler sorting
   */
  const handleSortChange = (sortBy: string, sortOrder: 'asc' | 'desc') => {
    setParams(prev => ({ ...prev, sortBy, sortOrder, page: 1 }));
  };

  /**
   * Handler bulk actions
   */
  const handleBulkAction = async (actionKey: string, items: User[], allPagesSelected: boolean = false) => {
    try {
      if (allPagesSelected) {
        addNotification({
          type: 'warning',
          message: 'Bulk action per tutte le pagine non ancora implementato'
        });
        return;
      }

      if (actionKey === 'bulk-activate') {
        const confirmed = await confirm({
          title: 'Conferma Attivazione Multipla',
          message: `Vuoi attivare ${items.length === 1 ? 'l\'utente selezionato' : `${items.length} utenti selezionati`}?`,
          confirmLabel: `Attiva ${items.length}`,
          type: 'info'
        });

        if (!confirmed) return;

        // Execute bulk activate with dedicated endpoint
        const userIds = items.map(user => user._id);
        const result = await bulkActivate.mutateAsync(userIds);

        if (result.failed > 0) {
          addNotification({
            type: 'warning',
            message: `${result.success} attivati, ${result.failed} non riusciti`
          });
        } else {
          addNotification({
            type: 'success',
            message: result.success === 1 ? '1 utente attivato' : `${result.success} utenti attivati`
          });
        }

        // Clear selection
        setSelectedUsers([]);
      } else if (actionKey === 'bulk-deactivate') {
        const confirmed = await confirm({
          title: 'Conferma Disattivazione Multipla',
          message: `Vuoi disattivare ${items.length === 1 ? 'l\'utente selezionato' : `${items.length} utenti selezionati`}? Non potranno più accedere finché non li riattivi. Il tuo utente non può essere disattivato.`,
          confirmLabel: `Disattiva ${items.length}`,
          type: 'danger'
        });

        if (!confirmed) return;

        // Execute bulk deactivate with dedicated endpoint
        const userIds = items.map(user => user._id);
        const result = await bulkDeactivate.mutateAsync(userIds);

        if (result.failed > 0) {
          addNotification({
            type: 'warning',
            message: `${result.success} disattivati, ${result.failed} non riusciti (il tuo utente non si disattiva)`
          });
        } else {
          addNotification({
            type: 'success',
            message: result.success === 1 ? '1 utente disattivato' : `${result.success} utenti disattivati`
          });
        }

        // Clear selection
        setSelectedUsers([]);
      }
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'esecuzione bulk action'
      });
    }
  };

  /**
   * Render error state
   */
  if (error) {
    return (
      <ManagementLayout>
        <div className={styles.errorContainer}>
          <h2>Errore nel caricamento utenti</h2>
          <p>{error instanceof Error ? error.message : 'Errore sconosciuto'}</p>
          <button onClick={() => refetch()}>Riprova</button>
        </div>
      </ManagementLayout>
    );
  }

  return (
    <ManagementLayout>
      <Head>
        <title>Utenti · Ten Penny Novels</title>
      </Head>

      <div className={styles.userList}>
        <header className={styles.header}>
          <h1>Gestione Utenti</h1>
          <p>{(data?.pagination.totalItems ?? 0) === 1 ? '1 utente' : `${data?.pagination.totalItems ?? 0} utenti`}</p>
        </header>

        {/* Filter Badge */}
        {urlFilter?.characterId && (
          <div className={styles.filterBadge}>
            <span className={styles.filterLabel}>
              🔓 Filtrato per personaggio
            </span>
            <button
              className={styles.filterRemove}
              onClick={() => {
                clearFilterHash();
                router.reload();
              }}
              title="Rimuovi filtro"
            >
              ✕
            </button>
          </div>
        )}

        <ConfigurableDataTable<User>
          tableName="user-list"
          data={data?.list ?? []}
          loading={isLoading || tableConfig.loading}
          onAction={handleAction}
          onSearchChange={handleSearchChange}
          renderActions={(user) => (
            <ContextMenu
              items={getMenuItems(user)}
              position="left"
              ariaLabel={`Menu azioni per ${user.username}`}
            />
          )}
          pagination={{
            page: params.page,
            pageSize: params.pageSize,
            total: data?.pagination.totalItems ?? 0,
            onPageChange: handlePageChange,
            onPageSizeChange: handlePageSizeChange
          }}
          sortBy={params.sortBy}
          sortOrder={params.sortOrder}
          onSortChange={handleSortChange}
          filters={filters}
          onFilterChange={handleFilterChange}
          selectedItems={selectedUsers}
          onSelectionChange={setSelectedUsers}
          onBulkAction={handleBulkAction}
          externalConfig={tableConfig.config ? {
            config: tableConfig.config,
            visibleColumns: visibleColumns,
            getNestedValue: tableConfig.getNestedValue,
            resolveConditionalValue: tableConfig.resolveConditionalValue
          } : undefined}
        />

        {activeSidePanel === 'edit' && currentUser && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Modifica ${currentUser.username}`,
              width: 'medium',
              fields: [
                { key: 'displayName', label: 'Nome Visualizzato', type: 'text', required: true, disabled: false },
                { key: 'email', label: 'Email', type: 'email', required: true, disabled: false },
                { key: 'canAccessAdminPanel', label: 'Accesso al pannello di gestione', type: 'checkbox', required: false, disabled: !canManageAccess, helpText: canManageAccess ? undefined : 'Lo cambia solo chi può gestire i permessi' },
                { key: 'accountStatus.isActive', label: 'Account attivo (se spento non può accedere)', type: 'checkbox', required: false, disabled: false },
                { key: 'accountStatus.isEmailVerified', label: 'Email Verificata', type: 'checkbox', required: false, disabled: false }
              ],
              actions: [
                { key: 'save', label: 'Salva', type: 'primary', loading: false },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{
              displayName: currentUser.displayName,
              email: currentUser.email,
              canAccessAdminPanel: currentUser.canAccessAdminPanel,
              'accountStatus.isActive': currentUser.accountStatus.isActive,
              'accountStatus.isEmailVerified': currentUser.accountStatus.isEmailVerified
            }}
            onAction={handleSidePanelAction}
            onClose={() => {
              setActiveSidePanel(null);
              setCurrentUser(null);
            }}
          />
        )}

        {activeSidePanel === 'assign-png' && currentUser && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Assegna PNG a ${currentUser.username}`,
              width: 'medium',
              fields: [
                { key: 'name', label: 'Nome', type: 'text', required: true, disabled: false },
                { key: 'surname', label: 'Cognome', type: 'text', required: false, disabled: false },
                { key: 'avatar', label: 'Avatar URL (opzionale)', type: 'text', required: false, disabled: false, placeholder: 'https://...', helpText: 'Inserisci URL oppure carica immagine dopo la creazione' },
                { key: 'description', label: 'Descrizione', type: 'textarea', required: false, disabled: false }
              ],
              actions: [
                { key: 'submit', label: 'Crea PNG', type: 'primary', loading: assignPNG.isPending },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{
              name: '',
              surname: '',
              avatar: '',
              description: ''
            }}
            onAction={async (action, formData) => {
              if (action === 'submit') {
                if (!currentUser?._id) {
                  addNotification({
                    type: 'error',
                    message: 'Errore: utente non selezionato correttamente'
                  });
                  return;
                }

                try {
                  await assignPNG.mutateAsync({
                    userId: currentUser._id,
                    data: formData
                  });
                  addNotification({ type: 'success', message: 'PNG assegnato con successo' });
                  setActiveSidePanel(null);
                  setCurrentUser(null);
                } catch (error) {
                  addNotification({
                    type: 'error',
                    message: error instanceof Error ? error.message : 'Errore nell\'assegnazione PNG'
                  });
                }
              } else if (action === 'cancel') {
                setActiveSidePanel(null);
                setCurrentUser(null);
              }
            }}
            onClose={() => {
              setActiveSidePanel(null);
              setCurrentUser(null);
            }}
          />
        )}

        {activeSidePanel === 'assign-master' && currentUser && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Assegna Master a ${currentUser.username}`,
              width: 'medium',
              fields: [
                { key: 'name', label: 'Nome', type: 'text', required: true, disabled: false },
                { key: 'surname', label: 'Cognome', type: 'text', required: false, disabled: false },
                { key: 'avatar', label: 'Avatar URL (opzionale)', type: 'text', required: false, disabled: false, placeholder: 'https://...', helpText: 'Inserisci URL oppure carica immagine dopo la creazione' }
              ],
              actions: [
                { key: 'submit', label: 'Crea Master', type: 'primary', loading: assignMaster.isPending },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{
              name: '',
              surname: '',
              avatar: ''
            }}
            onAction={async (action, formData) => {
              if (action === 'submit') {
                if (!currentUser?._id) {
                  addNotification({
                    type: 'error',
                    message: 'Errore: utente non selezionato correttamente'
                  });
                  return;
                }

                try {
                  await assignMaster.mutateAsync({
                    userId: currentUser._id,
                    data: formData
                  });
                  addNotification({ type: 'success', message: 'Master assegnato con successo' });
                  setActiveSidePanel(null);
                  setCurrentUser(null);
                } catch (error) {
                  addNotification({
                    type: 'error',
                    message: error instanceof Error ? error.message : 'Errore nell\'assegnazione Master'
                  });
                }
              } else if (action === 'cancel') {
                setActiveSidePanel(null);
                setCurrentUser(null);
              }
            }}
            onClose={() => {
              setActiveSidePanel(null);
              setCurrentUser(null);
            }}
          />
        )}

        {ConfirmDialogComponent}
      </div>
    </ManagementLayout>
  );
}
