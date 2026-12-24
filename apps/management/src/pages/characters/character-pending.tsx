/**
 * Character Pending Page
 *
 * Pagina personaggi in attesa di approvazione con ConfigurableDataTable.
 * Filtro fisso: status=pending
 */

import React, { useState, useMemo, useEffect } from 'react';
import Head from 'next/head';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { ConfigurableDataTable, FilterState } from '@/components/shared/ConfigurableDataTable';
import { SidePanel } from '@/components/shared/SidePanel';
import { CharacterReviewPanel } from '@/components/characters/CharacterReviewPanel';
import { AiReviewSection } from '@/components/characters/AiReviewSection';
import { useRunAiReview, useStoredAiReview } from '@/hooks/api/useCharacterAiReview';
import { useFeatureFlagsStore } from '@/store/featureFlagsStore';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { useConfirm } from '@/hooks/useConfirm';
import { useTableFilters } from '@/hooks/useTableFilters';
import { useTableConfig } from '@/hooks/useTableConfig';
import { useURLFilter } from '@/hooks/useURLFilter';
import { clearFilterHash } from '@/lib/utils/urlFilters';
import {
  useCharacters,
  useCharacterReviewDetail,
  useApproveCharacter,
  useRejectCharacter,
  useBulkApproveCharacters,
  useBulkRejectCharacters
} from '@/hooks/api/useCharacters';
import { useNotificationStore } from '@/store/notificationStore';
import type { Character, CharacterListParams } from '@/types/api/Character';
import styles from '@/styles/pages/CharacterList.module.scss';

export default function CharacterPending() {
  // State
  // La coda si legge dal più vecchio invio: chi aspetta da più tempo va in cima.
  const { filters, params, setParams, handleFilterChange: applyFilters, handleSearchChange } = useTableFilters<CharacterListParams>({
    page: 1,
    pageSize: 25,
    sortBy: 'metadata.submittedAt',
    sortOrder: 'asc',
    status: 'pending' // CRITICAL: Fixed filter for pending characters
  });
  const [selectedCharacters, setSelectedCharacters] = useState<Character[]>([]);
  const [currentCharacter, setCurrentCharacter] = useState<Character | null>(null);

  // URL filter (from notification click or external link)
  const urlFilter = useURLFilter<{ search?: string }>();
  const [defaultSearch, setDefaultSearch] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (urlFilter?.search) {
      setDefaultSearch(urlFilter.search);
      clearFilterHash();
    }
  }, [urlFilter]);

  // Hooks
  const { data, isLoading, error, refetch } = useCharacters(params);
  const reviewDetail = useCharacterReviewDetail(currentCharacter?._id ?? null);
  const tableConfig = useTableConfig('character-pending');
  const approveCharacter = useApproveCharacter();
  const rejectCharacter = useRejectCharacter();
  const bulkApprove = useBulkApproveCharacters();
  const bulkReject = useBulkRejectCharacters();
  const { confirm, confirmWithInput, ConfirmDialogComponent } = useConfirm();
  const addNotification = useNotificationStore(state => state.addNotification);

  // Analisi AI: l'azione esiste solo se la funzione è attiva (ENABLE_IA_CHARACTER_REVIEW + modello disponibile).
  const aiEnabled = useFeatureFlagsStore((s) => s.characterReviewAiEnabled);
  const storedAiReview = useStoredAiReview(currentCharacter?._id ?? null, aiEnabled);
  const runAiReview = useRunAiReview();
  const aiError = runAiReview.isError && runAiReview.variables === currentCharacter?._id
    ? (runAiReview.error instanceof Error ? runAiReview.error.message : 'Analisi non riuscita')
    : null;

  // Prepare visible columns
  const visibleColumns = useMemo(() => {
    if (!tableConfig.config) return [];
    return tableConfig.config.columns.filter(
      col => tableConfig.columnVisibility[col.key] !== false
    );
  }, [tableConfig.config, tableConfig.columnVisibility]);

  /**
   * Handler azioni row
   */
  const handleAction = async (action: string, character: Character) => {
    try {
      switch (action) {
        case 'view-details':
          setCurrentCharacter(character);
          break;

        case 'approve': {
          const confirmed = await confirm({
            title: 'Approvare il personaggio?',
            message: `${character.fullName} entra in gioco: vengono creati conto, rendita e dotazione iniziale e il giocatore può usarlo subito. Hai letto la scheda e il background?`,
            confirmLabel: 'Approva',
            type: 'info'
          });

          if (confirmed) {
            await approveCharacter.mutateAsync({ id: character._id });
            addNotification({ type: 'success', message: `${character.fullName} approvato con successo` });
            setCurrentCharacter(null);
          }
          break;
        }

        case 'reject': {
          const { confirmed, inputValue: reason } = await confirmWithInput({
            title: 'Rifiutare il personaggio?',
            message: `${character.fullName} torna in bozza: il giocatore potrà correggerlo e inviarlo di nuovo. Il motivo che scrivi qui gli arriva così com'è, quindi spiega cosa cambiare.`,
            confirmLabel: 'Rifiuta e rimanda in bozza',
            type: 'danger',
            input: {
              placeholder: 'Motivo del rifiuto...',
              required: true,
              multiline: true
            }
          });

          if (confirmed && reason) {
            await rejectCharacter.mutateAsync({ id: character._id, data: { note: reason.trim() } });
            addNotification({ type: 'success', message: `${character.fullName} rifiutato e rimandato in bozza` });
            setCurrentCharacter(null);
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
   * Handler filtering
   */
  const handleFilterChange = (newFilters: FilterState) => {
    applyFilters(newFilters);
    setParams(prev => ({ ...prev, status: 'pending' })); // Keep status=pending
  };

  /**
   * Handler bulk actions
   */
  const handleBulkAction = async (actionKey: string, items: Character[], allPagesSelected: boolean = false) => {
    try {
      if (actionKey === 'bulk-approve') {
        if (allPagesSelected) {
          addNotification({
            type: 'warning',
            message: 'Approvazione massiva per tutte le pagine non ancora implementata'
          });
          return;
        }

        const confirmed = await confirm({
          title: 'Conferma Approvazione Multipla',
          message: `Vuoi approvare ${items.length} ${items.length === 1 ? 'personaggio selezionato' : 'personaggi selezionati'}? Senza averne letto la scheda qui: per ognuno vengono creati conto, rendita e dotazione iniziale.`,
          confirmLabel: `Approva ${items.length}`,
          type: 'info'
        });

        if (!confirmed) return;

        const characterIds = items.map(c => c._id);
        const result = await bulkApprove.mutateAsync(characterIds);

        if (result.failed > 0) {
          addNotification({
            type: 'warning',
            message: `${result.success} approvati, ${result.failed} non riusciti: riprova da quelli rimasti in lista`
          });
        } else {
          addNotification({
            type: 'success',
            message: result.success === 1 ? '1 personaggio approvato' : `${result.success} personaggi approvati`
          });
        }

        setSelectedCharacters([]);
      } else if (actionKey === 'bulk-reject') {
        if (allPagesSelected) {
          addNotification({
            type: 'warning',
            message: 'Rifiuto massivo per tutte le pagine non ancora implementato'
          });
          return;
        }

        const { confirmed, inputValue: reason } = await confirmWithInput({
          title: 'Conferma Rifiuto Multiplo',
          message: `Vuoi rifiutare ${items.length} ${items.length === 1 ? 'personaggio selezionato' : 'personaggi selezionati'}? Tornano in bozza e ogni giocatore riceve lo stesso motivo.`,
          confirmLabel: `Rifiuta ${items.length}`,
          type: 'danger',
          input: {
            placeholder: 'Motivo del rifiuto...',
            required: true,
            multiline: true
          }
        });

        if (!confirmed || !reason) return;

        const characterIds = items.map(c => c._id);
        const result = await bulkReject.mutateAsync({ characterIds, reason: reason.trim() });

        if (result.failed > 0) {
          addNotification({
            type: 'warning',
            message: `${result.success} rifiutati, ${result.failed} non riusciti: riprova da quelli rimasti in lista`
          });
        } else {
          addNotification({
            type: 'success',
            message: result.success === 1 ? '1 personaggio rifiutato' : `${result.success} personaggi rifiutati`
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
        <title>Personaggi in attesa · Ten Penny Novels</title>
      </Head>

      <div className={styles.characterList}>
        <header className={styles.header}>
          <h1>⏳ Personaggi In Attesa di Approvazione</h1>
          <p>
            {(data?.pagination.totalItems ?? 0) === 1 ? '1 personaggio' : `${data?.pagination.totalItems ?? 0} personaggi`}
            {' '}da esaminare, dal più vecchio invio
          </p>
        </header>

        <ConfigurableDataTable<Character>
          tableName="character-pending"
          data={data?.list ?? []}
          loading={isLoading || tableConfig.loading}
          onAction={handleAction}
          defaultSearch={defaultSearch}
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

        {/* Side Panel: scheda completa + decisione */}
        {currentCharacter && (
          <SidePanel
            isOpen={true}
            config={{
              title: currentCharacter.fullName,
              subtitle: 'Leggi la scheda, poi approva o rimanda in bozza',
              width: 'large',
              fields: [],
              actions: [
                { key: 'approve', label: 'Approva', type: 'primary', loading: approveCharacter.isPending },
                { key: 'reject', label: 'Rifiuta…', type: 'danger', loading: rejectCharacter.isPending },
                { key: 'close', label: 'Chiudi', type: 'secondary', loading: false }
              ]
            }}
            data={{}}
            customContent={
              reviewDetail.isLoading ? (
                <div style={{ padding: 32, display: 'flex', justifyContent: 'center' }}><LoadingSpinner size="large" /></div>
              ) : reviewDetail.error || !reviewDetail.data ? (
                <div style={{ padding: 24 }}>
                  <p>Non riesco a caricare la scheda di {currentCharacter.fullName}.</p>
                  <button onClick={() => reviewDetail.refetch()}>Riprova</button>
                </div>
              ) : (
                <>
                  {aiEnabled && (
                    <AiReviewSection
                      review={storedAiReview.data}
                      isLoading={storedAiReview.isLoading}
                      isRunning={runAiReview.isPending && runAiReview.variables === currentCharacter._id}
                      error={aiError}
                      onRun={() => runAiReview.mutate(currentCharacter._id)}
                    />
                  )}
                  <CharacterReviewPanel detail={reviewDetail.data} />
                </>
              )
            }
            onAction={(action) => {
              if (action === 'close') setCurrentCharacter(null);
              else void handleAction(action, currentCharacter);
            }}
            onClose={() => setCurrentCharacter(null)}
          />
        )}

        {ConfirmDialogComponent}
      </div>
    </ManagementLayout>
  );
}
