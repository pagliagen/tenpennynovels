/**
 * Character List Page
 *
 * Pagina gestione personaggi con ConfigurableDataTable, SidePanel, e TanStack Query.
 * Max 200 linee per mantenibilità.
 */

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { ConfigurableDataTable, FilterState } from '@/components/shared/ConfigurableDataTable';
import { ContextMenu, ContextMenuItem } from '@/components/shared/ContextMenu';
import { SidePanel } from '@/components/shared/SidePanel';
import { ImageUploader } from '@/components/shared/ImageUploader';
import { GenerateImageButton } from '@/components/shared/GenerateImageButton';
import { useConfirm } from '@/hooks/useConfirm';
import { useTableConfig } from '@/hooks/useTableConfig';
import { useTableFilters } from '@/hooks/useTableFilters';
import {
  useCharacters,
  useUpdateCharacter,
  useDeleteCharacter,
  useApproveCharacter,
  useRejectCharacter,
  useRevertCharacterToDraft,
  useBulkApproveCharacters,
  useBulkRejectCharacters,
  useBulkDeleteCharacters
} from '@/hooks/api/useCharacters';
import { useCharacterFinances, useUpdateCharacterFinances } from '@/hooks/api/useCharacterFinances';
import { useNotificationStore } from '@/store/notificationStore';
import { useFeatureFlagsStore } from '@/store/featureFlagsStore';
import { BotsPanel } from '@/components/bots/BotsPanel';
import { useURLFilter } from '@/hooks/useURLFilter';
import { clearFilterHash } from '@/lib/utils/urlFilters';
import { FormField } from '@/components/shared/FormField';
import { CharacterFinancesContent, type CharacterFinancesFormData } from '@/components/characters/CharacterFinancesContent';
import type { Character, CharacterListParams } from '@/types/api/Character';
import styles from '@/styles/pages/CharacterList.module.scss';

function CharacterEditContent({
  character,
  avatar,
  onAvatarChange,
  onAvatarGenerated
}: {
  character: Character;
  avatar: string;
  onAvatarChange: (url: string) => void;
  onAvatarGenerated: () => void;
}) {
  return (
    <div className={styles.editFormStack}>
      <FormField label="Nome" name="name" value={character.name} disabled type="text" />
      <FormField label="Cognome" name="surname" value={character.surname || ''} disabled type="text" />
      <FormField label="Età" name="age" value={character.age} disabled type="number" />

      <div className={styles.editFormSection}>
        <h3 className={styles.editFormSectionTitle}>
          Avatar
        </h3>

        <ImageUploader
          value={avatar}
          onChange={onAvatarChange}
          entityType="characters"
          entityId={character._id}
          enableCrop={true}
        />

        <GenerateImageButton
          entityType="character"
          entityId={character._id}
          entityName={`${character.name} ${character.surname || ''}`.trim()}
          onSuccess={(url) => {
            onAvatarChange(url);
            onAvatarGenerated();
          }}
        />
      </div>
    </div>
  );
}

export default function CharacterList() {
  // State
  const [selectedTab, setSelectedTab] = useState<'all' | 'pg_principale' | 'png' | 'pg_master' | 'bot'>('all');
  const botAdminEnabled = useFeatureFlagsStore((s) => s.botAdminEnabled);
  // Il flag può spegnersi mentre il tab è aperto (servizio giù): si torna a «Tutti» invece di mostrare un pannello morto.
  const activeTab = selectedTab === 'bot' && !botAdminEnabled ? 'all' : selectedTab;
  const { filters, params, setParams, handleFilterChange, handleSearchChange } = useTableFilters<CharacterListParams>({
    page: 1,
    pageSize: 25,
    sortBy: 'metadata.createdAt',
    sortOrder: 'desc'
  });
  const [selectedCharacters, setSelectedCharacters] = useState<Character[]>([]);
  // Cambiando tipo si riparte dalla prima pagina (altrimenti si può restare su una pagina che non esiste più).
  const setActiveTab = (tab: typeof selectedTab) => {
    setSelectedTab(tab);
    setParams(prev => ({ ...prev, page: 1 }));
  };
  const [activeSidePanel, setActiveSidePanel] = useState<'edit' | 'view' | 'reject' | 'bulk-reject' | 'finances' | null>(null);
  const [currentCharacter, setCurrentCharacter] = useState<Character | null>(null);
  const [characterToReject, setCharacterToReject] = useState<Character | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [bulkRejectCharacters, setBulkRejectCharacters] = useState<Character[]>([]);
  const [bulkRejectReason, setBulkRejectReason] = useState<string>('');
  const [editFormData, setEditFormData] = useState({ avatar: '' });
  const [financesFormData, setFinancesFormData] = useState<CharacterFinancesFormData | null>(null);

  // Hooks
  const router = useRouter();
  const urlFilter = useURLFilter<{ userId?: string }>();

  // Apply URL filter to params
  const filteredParams = useMemo(() => {
    // Il tipo si filtra sul server: filtrare la pagina già scaricata falsava totale e paginazione.
    const withType: CharacterListParams = activeTab === 'all' || activeTab === 'bot'
      ? params
      : { ...params, characterType: activeTab };
    if (urlFilter?.userId) {
      return { ...withType, userId: urlFilter.userId };
    }
    return withType;
  }, [params, urlFilter, activeTab]);

  const { data, isLoading, error, refetch } = useCharacters(filteredParams);
  const tableConfig = useTableConfig('character-list');
  const updateCharacter = useUpdateCharacter();
  const deleteCharacter = useDeleteCharacter();
  const approveCharacter = useApproveCharacter();
  const rejectCharacter = useRejectCharacter();
  const revertToDraft = useRevertCharacterToDraft();
  const bulkApprove = useBulkApproveCharacters();
  const bulkReject = useBulkRejectCharacters();
  const bulkDelete = useBulkDeleteCharacters();
  const { confirm, ConfirmDialogComponent } = useConfirm();
  const addNotification = useNotificationStore(state => state.addNotification);

  const financesCharacterId = activeSidePanel === 'finances' ? currentCharacter?._id ?? '' : '';
  const financesQuery = useCharacterFinances(financesCharacterId);
  const updateFinances = useUpdateCharacterFinances();

  const filteredData = data?.list ?? [];

  // Prepare visible columns for ConfigurableDataTable
  const visibleColumns = useMemo(() => {
    if (!tableConfig.config) return [];
    return tableConfig.config.columns.filter(
      col => tableConfig.columnVisibility[col.key] !== false
    );
  }, [tableConfig.config, tableConfig.columnVisibility]);

  // Initialize form data when character is selected for editing
  useEffect(() => {
    if (activeSidePanel === 'edit' && currentCharacter) {
      setEditFormData({ avatar: currentCharacter.avatar || '' });
    }
  }, [activeSidePanel, currentCharacter]);

  // Initialize finances form data once loaded (only once per opening — do not
  // overwrite in-progress edits on background refetch)
  useEffect(() => {
    if (activeSidePanel === 'finances' && financesQuery.data && !financesFormData) {
      const f = financesQuery.data;
      setFinancesFormData({
        cash: f.cash,
        bankDeposit: f.bankDeposit,
        financeSkillValue: f.financeSkillValue,
        creditLineMaxWeekly: f.creditLine.maxWeekly,
        creditLineCurrentAvailable: f.creditLine.currentAvailable
      });
    }
    if (activeSidePanel !== 'finances' && financesFormData) {
      setFinancesFormData(null);
    }
  }, [activeSidePanel, financesQuery.data, financesFormData]);

  /**
   * Handler azioni row
   */
  const handleAction = async (action: string, character: Character) => {
    try {
      switch (action) {
        case 'edit':
          setCurrentCharacter(character);
          setActiveSidePanel('edit');
          break;

        case 'view-details':
          setCurrentCharacter(character);
          setActiveSidePanel('view');
          break;

        case 'finances':
          setCurrentCharacter(character);
          setActiveSidePanel('finances');
          break;

        case 'approve': {
          const confirmed = await confirm({
            title: 'Conferma Approvazione',
            message: `Sei sicuro di voler approvare ${character.fullName}?`
          });

          if (confirmed) {
            await approveCharacter.mutateAsync({ id: character._id });
            addNotification({ type: 'success', message: `${character.fullName} approvato con successo` });
          }
          break;
        }

        case 'reject': {
          // Open SidePanel to request rejection reason (like ban system)
          setCharacterToReject(character);
          setRejectReason('');
          setActiveSidePanel('reject');
          break;
        }

        case 'revert-to-draft': {
          const confirmed = await confirm({
            title: 'Riporta in bozza',
            message: `${character.fullName} è già approvato: riportarlo in bozza gli impedirà di giocare finché non viene ri-sottomesso e ri-approvato. Il giocatore riceverà una notifica. Continuare?`,
            confirmLabel: 'Riporta in bozza',
            type: 'danger'
          });

          if (confirmed) {
            await revertToDraft.mutateAsync({ id: character._id });
            addNotification({ type: 'success', message: `${character.fullName} riportato in bozza` });
          }
          break;
        }

        case 'delete': {
          const confirmed = await confirm({
            title: 'Conferma Eliminazione',
            message: `Sei sicuro di voler eliminare ${character.fullName}? Questa azione è irreversibile.`
          });

          if (confirmed) {
            await deleteCharacter.mutateAsync(character._id);
            addNotification({ type: 'success', message: `${character.fullName} eliminato` });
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
   * Azioni riga: quelle da config + "Riporta in bozza", visibile solo se il
   * personaggio è approvato (non esprimibile nel JSON di config, che non
   * supporta condizioni per-riga sulle action — solo su campi dei SidePanel).
   */
  const renderCharacterActions = (character: Character) => {
    if (!tableConfig.config?.actions) return null;

    const items: ContextMenuItem[] = tableConfig.config.actions.map(action => ({
      key: action.key,
      label: action.label,
      icon: action.icon,
      variant: action.type === 'danger' ? 'danger' : action.type === 'success' ? 'success' : 'default',
      onClick: () => handleAction(action.key, character)
    }));

    if (character.playerStatus === 'approved') {
      items.push({
        key: 'revert-to-draft',
        label: 'Riporta in bozza',
        icon: '📋',
        variant: 'danger',
        onClick: () => handleAction('revert-to-draft', character)
      });
    }

    return (
      <ContextMenu
        items={items}
        position="left"
        ariaLabel={`Azioni per ${character.fullName}`}
      />
    );
  };

  /**
   * Handler SidePanel save
   */
  const handleSidePanelAction = async (action: string, formData: Record<string, unknown>) => {
    if (action === 'save' && activeSidePanel === 'finances' && currentCharacter && financesFormData) {
      if (financesFormData.creditLineCurrentAvailable > financesFormData.creditLineMaxWeekly * 4) {
        addNotification({ type: 'error', message: 'Il credito disponibile non può superare 4 rendite settimanali' });
        return;
      }
      try {
        await updateFinances.mutateAsync({
          characterId: currentCharacter._id,
          data: {
            cash: financesFormData.cash,
            bankDeposit: financesFormData.bankDeposit,
            financeSkillValue: financesFormData.financeSkillValue,
            creditLine: {
              maxWeekly: financesFormData.creditLineMaxWeekly,
              currentAvailable: financesFormData.creditLineCurrentAvailable
            }
          }
        });

        addNotification({ type: 'success', message: 'Finanze aggiornate con successo' });
        setActiveSidePanel(null);
        setCurrentCharacter(null);
      } catch (error) {
        addNotification({
          type: 'error',
          message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento delle finanze'
        });
      }
    } else if (action === 'save' && currentCharacter) {
      try {
        await updateCharacter.mutateAsync({
          id: currentCharacter._id,
          data: { ...formData, avatar: editFormData.avatar }
        });

        addNotification({ type: 'success', message: 'Personaggio aggiornato con successo' });
        setActiveSidePanel(null);
        setCurrentCharacter(null);
      } catch (error) {
        addNotification({
          type: 'error',
          message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento'
        });
      }
    } else if (action === 'cancel') {
      setActiveSidePanel(null);
      setCurrentCharacter(null);
    }
  };

  /**
   * Handler reject submit
   */
  const handleRejectSubmit = async (reason: string) => {
    if (!characterToReject || !reason?.trim()) {
      addNotification({ type: 'error', message: 'Motivo del rifiuto obbligatorio' });
      return;
    }

    try {
      await rejectCharacter.mutateAsync({
        id: characterToReject._id,
        data: { note: reason.trim() }
      });
      addNotification({ type: 'success', message: `${characterToReject.fullName} rifiutato` });
      setActiveSidePanel(null);
      setCharacterToReject(null);
      setRejectReason('');
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nel rifiuto del personaggio'
      });
    }
  };

  /**
   * Handler bulk reject submit
   */
  const handleBulkRejectSubmit = async (reason: string) => {
    if (bulkRejectCharacters.length === 0 || !reason?.trim()) {
      addNotification({ type: 'error', message: 'Motivo del rifiuto obbligatorio' });
      return;
    }

    try {
      const characterIds = bulkRejectCharacters.map(c => c._id);
      const result = await bulkReject.mutateAsync({ characterIds, reason: reason.trim() });

      if (result.failed > 0) {
        addNotification({
          type: 'warning',
          message: `${result.success} personaggi rifiutati, ${result.failed} falliti`
        });
      } else {
        addNotification({
          type: 'success',
          message: `${result.success} personaggi rifiutati con successo`
        });
      }

      setActiveSidePanel(null);
      setBulkRejectCharacters([]);
      setBulkRejectReason('');
      setSelectedCharacters([]);
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nel rifiuto multiplo'
      });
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
  const handleBulkAction = async (actionKey: string, items: Character[], allPagesSelected: boolean = false) => {
    try {
      if (allPagesSelected) {
        addNotification({
          type: 'warning',
          message: 'Bulk action per tutte le pagine non ancora implementato'
        });
        return;
      }

      if (actionKey === 'bulk-approve') {
        const confirmed = await confirm({
          title: 'Conferma Approvazione Multipla',
          message: `Vuoi approvare ${items.length} personaggi selezionati? Verranno creati finanziamenti e inventari iniziali.`,
          confirmLabel: 'Approva',
          type: 'info'
        });

        if (!confirmed) return;

        const characterIds = items.map(c => c._id);
        const result = await bulkApprove.mutateAsync(characterIds);

        if (result.failed > 0) {
          addNotification({
            type: 'warning',
            message: `${result.success} personaggi approvati, ${result.failed} falliti`
          });
        } else {
          addNotification({
            type: 'success',
            message: `${result.success} personaggi approvati con successo`
          });
        }

        setSelectedCharacters([]);
      } else if (actionKey === 'bulk-reject') {
        // Open SidePanel to request rejection reason
        setBulkRejectCharacters(items);
        setBulkRejectReason('');
        setActiveSidePanel('bulk-reject');
        return;
      } else if (actionKey === 'bulk-delete') {
        const confirmed = await confirm({
          title: 'Conferma Eliminazione Multipla',
          message: `Vuoi eliminare ${items.length} personaggi selezionati? Questa azione è irreversibile.`,
          confirmLabel: 'Elimina',
          type: 'danger'
        });

        if (!confirmed) return;

        const characterIds = items.map(c => c._id);
        const result = await bulkDelete.mutateAsync(characterIds);

        if (result.failed > 0) {
          addNotification({
            type: 'warning',
            message: `${result.success} personaggi eliminati, ${result.failed} falliti`
          });
        } else {
          addNotification({
            type: 'success',
            message: `${result.success} personaggi eliminati con successo`
          });
        }

        setSelectedCharacters([]);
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
          <h2>Errore nel caricamento personaggi</h2>
          <p>{error instanceof Error ? error.message : 'Errore sconosciuto'}</p>
          <button onClick={() => refetch()}>Riprova</button>
        </div>
      </ManagementLayout>
    );
  }

  return (
    <ManagementLayout>
      <Head>
        <title>Personaggi · Ten Penny Novels</title>
      </Head>

      <div className={styles.characterList}>
        <header className={styles.header}>
          <h1>Gestione Personaggi</h1>
          {activeTab !== 'bot' && (
            <p>{(data?.pagination.totalItems ?? 0) === 1 ? '1 personaggio' : `${data?.pagination.totalItems ?? 0} personaggi`}</p>
          )}
        </header>

        {/* Character Type Tabs */}
        <div className={styles.tabs}>
          <button
            className={`${styles.tab} ${activeTab === 'all' ? styles.active : ''}`}
            onClick={() => setActiveTab('all')}
          >
            Tutti
          </button>
          <button
            className={`${styles.tab} ${activeTab === 'pg_principale' ? styles.active : ''}`}
            onClick={() => setActiveTab('pg_principale')}
          >
            PG Principale
          </button>
          <button
            className={`${styles.tab} ${activeTab === 'png' ? styles.active : ''}`}
            onClick={() => setActiveTab('png')}
          >
            PNG
          </button>
          <button
            className={`${styles.tab} ${activeTab === 'pg_master' ? styles.active : ''}`}
            onClick={() => setActiveTab('pg_master')}
          >
            Master
          </button>
          {/* Strumento da sviluppo: compare solo con ENABLE_BOT_CHARACTERS e il character-bot raggiungibile. */}
          {botAdminEnabled && (
            <button
              className={`${styles.tab} ${activeTab === 'bot' ? styles.active : ''}`}
              onClick={() => setActiveTab('bot')}
            >
              Bot
            </button>
          )}
        </div>

        {activeTab === 'bot' ? (
          <BotsPanel />
        ) : (
          <>
        {/* Filter Badge */}
        {urlFilter?.userId && (
          <div className={styles.filterBadge}>
            <span className={styles.filterLabel}>
              🔓 Filtrato per utente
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

        <ConfigurableDataTable<Character>
          tableName="character-list"
          data={filteredData}
          loading={isLoading || tableConfig.loading}
          onAction={handleAction}
          renderActions={renderCharacterActions}
          onSearchChange={handleSearchChange}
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
          selectedItems={selectedCharacters}
          onSelectionChange={setSelectedCharacters}
          onBulkAction={handleBulkAction}
          externalConfig={tableConfig.config ? {
            config: tableConfig.config,
            visibleColumns: visibleColumns,
            getNestedValue: tableConfig.getNestedValue,
            resolveConditionalValue: tableConfig.resolveConditionalValue
          } : undefined}
        />
          </>
        )}

        {activeSidePanel === 'edit' && currentCharacter && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Modifica ${currentCharacter.fullName}`,
              width: 'medium',
              fields: [],
              actions: [
                { key: 'save', label: 'Salva', type: 'primary', loading: false },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{
              name: currentCharacter.name,
              surname: currentCharacter.surname,
              age: currentCharacter.age,
              status: currentCharacter.status
            }}
            customContent={
              <CharacterEditContent
                character={currentCharacter}
                avatar={editFormData.avatar}
                onAvatarChange={(url) => setEditFormData(prev => ({ ...prev, avatar: url }))}
                onAvatarGenerated={() => addNotification({ type: 'success', message: 'Avatar generato con successo!' })}
              />
            }
            onAction={handleSidePanelAction}
            onClose={() => {
              setActiveSidePanel(null);
              setCurrentCharacter(null);
            }}
          />
        )}

        {/* Side Panel: Character Finances (patrimonio, Valore di Credito, rendita settimanale) */}
        {activeSidePanel === 'finances' && currentCharacter && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Finanze — ${currentCharacter.fullName}`,
              width: 'medium',
              fields: [],
              actions: [
                { key: 'save', label: 'Salva', type: 'primary', loading: updateFinances.isPending },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{}}
            customContent={
              <CharacterFinancesContent
                isLoading={financesQuery.isLoading || !financesFormData}
                error={financesQuery.error instanceof Error ? financesQuery.error.message : null}
                formData={financesFormData ?? {
                  cash: 0,
                  bankDeposit: 0,
                  financeSkillValue: 1,
                  creditLineMaxWeekly: 0,
                  creditLineCurrentAvailable: 0
                }}
                onChange={setFinancesFormData}
              />
            }
            onAction={handleSidePanelAction}
            onClose={() => {
              setActiveSidePanel(null);
              setCurrentCharacter(null);
              setFinancesFormData(null);
            }}
          />
        )}

        {/* Side Panel: Reject Character */}
        {activeSidePanel === 'reject' && characterToReject && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Rifiuta ${characterToReject.fullName}`,
              width: 'medium',
              fields: [
                { key: 'characterName', label: 'Personaggio', type: 'text', required: false, disabled: true },
                { key: 'userName', label: 'Giocatore', type: 'text', required: false, disabled: true },
                {
                  key: 'rejectReason',
                  label: 'Motivo Rifiuto',
                  type: 'textarea',
                  required: false,
                  disabled: false,
                  placeholder: 'Inserisci il motivo del rifiuto (obbligatorio)...'
                }
              ],
              actions: [
                { key: 'submit', label: 'Rifiuta Personaggio', type: 'danger', loading: rejectCharacter.isPending },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{
              characterName: characterToReject.fullName,
              userName: characterToReject.user?.username || 'Unknown',
              rejectReason: ''
            }}
            onAction={(action, formData) => {
              if (action === 'submit') {
                const reason = formData.rejectReason as string;
                handleRejectSubmit(reason);
              } else if (action === 'cancel') {
                setActiveSidePanel(null);
                setCharacterToReject(null);
                setRejectReason('');
              }
            }}
            onClose={() => {
              setActiveSidePanel(null);
              setCharacterToReject(null);
              setRejectReason('');
            }}
          />
        )}

        {/* Side Panel: Bulk Reject Characters */}
        {activeSidePanel === 'bulk-reject' && bulkRejectCharacters.length > 0 && (
          <SidePanel
            isOpen={true}
            config={{
              title: `Rifiuta ${bulkRejectCharacters.length} personaggi`,
              width: 'medium',
              fields: [
                {
                  key: 'characters',
                  label: 'Personaggi Selezionati',
                  type: 'text',
                  required: false,
                  disabled: true
                },
                {
                  key: 'bulkRejectReason',
                  label: 'Motivo Rifiuto (applicato a tutti)',
                  type: 'textarea',
                  required: false,
                  disabled: false,
                  placeholder: 'Inserisci il motivo del rifiuto che verrà applicato a tutti i personaggi selezionati...'
                }
              ],
              actions: [
                {
                  key: 'submit',
                  label: `Rifiuta ${bulkRejectCharacters.length} Personaggi`,
                  type: 'danger',
                  loading: bulkReject.isPending
                },
                { key: 'cancel', label: 'Annulla', type: 'secondary', loading: false }
              ]
            }}
            data={{
              characters: bulkRejectCharacters.map(c => c.fullName).join(', '),
              bulkRejectReason: ''
            }}
            onAction={(action, formData) => {
              if (action === 'submit') {
                const reason = formData.bulkRejectReason as string;
                handleBulkRejectSubmit(reason);
              } else if (action === 'cancel') {
                setActiveSidePanel(null);
                setBulkRejectCharacters([]);
                setBulkRejectReason('');
              }
            }}
            onClose={() => {
              setActiveSidePanel(null);
              setBulkRejectCharacters([]);
              setBulkRejectReason('');
            }}
          />
        )}

        {ConfirmDialogComponent}
      </div>
    </ManagementLayout>
  );
}
