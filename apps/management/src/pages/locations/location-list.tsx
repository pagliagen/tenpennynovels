/**
 * Location List Page
 *
 * Mostra le location come albero gerarchico (root → district → location).
 * Azioni: crea, modifica, elimina location.
 */

import React, { useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { filterTree, FILTER_LABELS, type LocationFilter } from '@/lib/locationFilter';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { LocationTreeView } from '@/components/locations/LocationTreeView';
import { CreateLocationModal } from '@/components/locations/CreateLocationModal';
import { EditLocationModal } from '@/components/locations/EditLocationModal';
import { useConfirm } from '@/hooks/useConfirm';
import {
  useLocationHierarchy,
  useLocationStats,
  useDeleteLocation,
  useReorderLocations
} from '@/hooks/api/useLocations';
import { useNotificationStore } from '@/store/notificationStore';
import type { LocationLevel, LocationStatsResponse, LocationTreeNode } from '@/types/api/Location';
import styles from '@/styles/pages/LocationList.module.scss';

const STAT_CARDS: { filter: LocationFilter; label: string; value: (s: LocationStatsResponse) => number }[] = [
  { filter: 'all', label: 'Totali', value: (s) => s.total },
  { filter: 'visible', label: 'Visibili', value: (s) => s.visible },
  { filter: 'occupied', label: 'Occupanti', value: (s) => s.activeOccupants },
  { filter: 'chat', label: 'Con Chat', value: (s) => s.withChat },
  { filter: 'shop', label: 'Con Shop', value: (s) => s.withShop }
];

function findNode(nodes: LocationTreeNode[], id: string): LocationTreeNode | null {
  for (const n of nodes) {
    if (n._id === id) return n;
    const inner = findNode(n.children, id);
    if (inner) return inner;
  }
  return null;
}

export default function LocationList() {
  const router = useRouter();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [preselectedParentId, setPreselectedParentId] = useState<string | null>(null);
  const [preselectedLevel, setPreselectedLevel] = useState<LocationLevel | undefined>(undefined);

  const { data: hierarchy, isLoading: hierarchyLoading, error: hierarchyError } = useLocationHierarchy();
  const { data: stats } = useLocationStats();
  const [filter, setFilter] = useState<LocationFilter>('all');
  const filtered = useMemo(() => filterTree(hierarchy?.tree ?? [], filter), [hierarchy, filter]);
  const deleteLocation = useDeleteLocation();
  const reorderLocations = useReorderLocations();
  const { confirmWithInput, ConfirmDialogComponent } = useConfirm();
  const addNotification = useNotificationStore(state => state.addNotification);

  // `?edit=<id>` (dalla Revisione canone) apre subito la modifica di quella location.
  const editParam = typeof router.query.edit === 'string' ? router.query.edit : null;
  useEffect(() => {
    if (!router.isReady || !editParam) return;
    setSelectedLocationId(editParam);
    setEditModalOpen(true);
    void router.replace(router.pathname, undefined, { shallow: true });
  }, [router, editParam]);

  const handleCreateChild = (parentId: string, parentLevel: string) => {
    setPreselectedParentId(parentId);
    const childLevel: LocationLevel = parentLevel === 'root' ? 'district' : 'location';
    setPreselectedLevel(childLevel);
    setCreateModalOpen(true);
  };

  const handleEditLocation = (locationId: string) => {
    setSelectedLocationId(locationId);
    setEditModalOpen(true);
  };

  const handleReorder = (parentId: string | null, orderedIds: string[]) => {
    // Update ottimistico nell'hook; qui solo l'errore (l'hook ha già rimesso l'ordine di prima).
    reorderLocations.mutate(
      { parentId, orderedIds },
      {
        onError: (error) =>
          addNotification({
            type: 'error',
            message: error instanceof Error ? error.message : 'Errore nel riordino'
          })
      }
    );
  };

  const handleDeleteLocation = async (locationId: string, locationName: string) => {
    const node = findNode(hierarchy?.tree ?? [], locationId);
    const children = node?.children.length ?? 0;
    const present = node?.currentOccupants ?? 0;
    const consequences = [
      children > 0
        ? `Le ${children} sotto-location salgono di un livello e restano nel gioco.`
        : null,
      present > 0
        ? `${present} personagg${present === 1 ? 'io presente viene' : 'i presenti vengono'} tolt${present === 1 ? 'o' : 'i'} dalla location.`
        : null,
      'La location viene archiviata in «Record Cancellati».'
    ].filter(Boolean).join(' ');

    const { confirmed, inputValue } = await confirmWithInput({
      title: `Elimina «${locationName}»`,
      message: consequences,
      type: 'danger',
      confirmLabel: 'Elimina',
      input: { placeholder: 'Motivo dell\'eliminazione (obbligatorio)', required: true, multiline: true }
    });
    if (!confirmed || !inputValue) return;

    try {
      await deleteLocation.mutateAsync({ id: locationId, reason: inputValue, forceDelete: true });
      addNotification({ type: 'success', message: `Location "${locationName}" eliminata` });
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'eliminazione'
      });
    }
  };

  if (hierarchyError) {
    return (
      <ManagementLayout>
        <div className={styles.errorContainer}>
          <h2>Errore nel caricamento location</h2>
          <p>{hierarchyError instanceof Error ? hierarchyError.message : 'Errore sconosciuto'}</p>
          <button onClick={() => window.location.reload()}>Riprova</button>
        </div>
      </ManagementLayout>
    );
  }

  return (
    <ManagementLayout>
      <Head>
        <title>Gestione Location · Ten Penny Novels</title>
      </Head>

      <div className={styles.locationList}>
        <header className={styles.header}>
          <div>
            <h1>Gestione Location</h1>
            <p>Totale: {hierarchy?.totalLocations ?? 0} location ({hierarchy?.publicLocations ?? 0} pubbliche, {hierarchy?.privateLocations ?? 0} private)</p>
          </div>
          <div className={styles.headerActions}>
            <button
              className={styles.createButton}
              onClick={() => {
                setPreselectedParentId(null);
                setPreselectedLevel('root');
                setCreateModalOpen(true);
              }}
            >
              + Crea Location
            </button>
          </div>
        </header>

        {/* Stats: ogni card è anche un filtro dell'albero */}
        {stats && (
          <div className={styles.statsBar}>
            {STAT_CARDS.map(({ filter: key, label, value }) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={classNames(styles.statCard, styles.statButton, active && styles.statActive)}
                  aria-pressed={active}
                  onClick={() => setFilter(active ? 'all' : key)}
                >
                  <div className={styles.statValue}>{value(stats)}</div>
                  <div className={styles.statLabel}>{active ? `✓ ${label}` : label}</div>
                </button>
              );
            })}
          </div>
        )}

        {filter !== 'all' && filtered.shown && (
          <div className={styles.filterBar} role="status">
            <span>
              Filtro «{FILTER_LABELS[filter]}»: {filtered.matching.size} location
              {filtered.matching.size === 0 ? ' (nessuna)' : ''}.
              {filtered.shown.size > filtered.matching.size && ' I livelli sbiaditi sono mostrati solo per contesto.'}
            </span>
            <button type="button" className={styles.clearFilter} onClick={() => setFilter('all')}>
              Rimuovi filtro
            </button>
          </div>
        )}

        {/* Tree View */}
        {hierarchyLoading ? (
          <div className={styles.loading}>Caricamento...</div>
        ) : filter !== 'all' && filtered.matching.size === 0 ? (
          <div className={styles.loading}>Nessuna location corrisponde al filtro «{FILTER_LABELS[filter]}».</div>
        ) : (
          <LocationTreeView
            tree={hierarchy?.tree ?? []}
            onEditLocation={handleEditLocation}
            onCreateChild={handleCreateChild}
            onDeleteLocation={handleDeleteLocation}
            onReorder={handleReorder}
            filter={filtered.shown ? { shown: filtered.shown, matching: filtered.matching } : null}
          />
        )}

        {ConfirmDialogComponent}

        {createModalOpen && (
          <CreateLocationModal
            isOpen={createModalOpen}
            onClose={() => {
              setCreateModalOpen(false);
              setPreselectedParentId(null);
              setPreselectedLevel(undefined);
            }}
            preselectedParentId={preselectedParentId}
            preselectedLevel={preselectedLevel}
          />
        )}

        {editModalOpen && selectedLocationId && (
          <EditLocationModal
            isOpen={editModalOpen}
            onClose={() => {
              setEditModalOpen(false);
              setSelectedLocationId(null);
            }}
            locationId={selectedLocationId}
          />
        )}
      </div>
    </ManagementLayout>
  );
}
