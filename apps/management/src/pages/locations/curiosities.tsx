/**
 * Curiosità delle location ad albero: root → distretto.
 * Per ora si gestiscono solo sui distretti (le location sotto un distretto non compaiono);
 * ogni root mostra quante ne contengono i suoi distretti.
 */
import React, { useEffect, useState, type CSSProperties } from 'react';
import Head from 'next/head';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import {
  CuriosityEditor,
  hasIncompleteCuriosity,
  withoutBlankCuriosities
} from '@/components/locations/CuriosityEditor';
import { useLocationHierarchy, useUpdateLocationDescriptive } from '@/hooks/api/useLocations';
import { useNotificationStore } from '@/store/notificationStore';
import type { LocationCuriosity, LocationTreeNode } from '@/types/api/Location';
import styles from '@/styles/pages/LocationDescriptive.module.scss';

const isDistrict = (n: LocationTreeNode): boolean => n.locationLevel === 'district';

/** Distretti discendenti di un nodo (o il nodo stesso se è un distretto). */
function districtsOf(node: LocationTreeNode): LocationTreeNode[] {
  return isDistrict(node) ? [node] : node.children.flatMap(districtsOf);
}

const bySortOrder = (a: LocationTreeNode, b: LocationTreeNode): number => a.sortOrder - b.sortOrder;

function sameCuriosities(a: LocationCuriosity[], b: LocationCuriosity[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function LeafEditor({ node, depth }: { node: LocationTreeNode; depth: number }): React.ReactElement {
  const [draft, setDraft] = useState<LocationCuriosity[]>(node.curiosities);
  const { mutate, isPending } = useUpdateLocationDescriptive();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const cleaned = withoutBlankCuriosities(draft);
  const changed = !sameCuriosities(cleaned, node.curiosities);

  // Chiudere la scheda con modifiche non salvate chiede conferma al browser.
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  const save = (): void => {
    mutate(
      { id: node._id, patch: { curiosities: cleaned } },
      {
        onSuccess: () => {
          setDraft(cleaned);
          addNotification({ type: 'success', message: `Curiosità di "${node.name}" salvate` });
        },
        onError: (error) =>
          addNotification({ type: 'error', message: error instanceof Error ? error.message : 'Errore nel salvataggio' })
      }
    );
  };

  return (
    <div className={styles.editor} style={{ '--depth': depth } as CSSProperties}>
      <CuriosityEditor locationId={node._id} curiosities={draft} onChange={setDraft} />
      <div className={styles.editorActions}>
        <button
          type="button"
          className={styles.smallBtn}
          disabled={!changed || isPending || hasIncompleteCuriosity(draft)}
          onClick={save}
        >
          Salva
        </button>
        <button
          type="button"
          className={`${styles.smallBtn} ${styles.secondary}`}
          disabled={!changed}
          onClick={() => setDraft(node.curiosities)}
        >
          Annulla modifiche
        </button>
        {changed && <span className={styles.unsaved}>Modifiche non salvate: premi Salva</span>}
      </div>
    </div>
  );
}

function CuriosityNode({ node, depth }: { node: LocationTreeNode; depth: number }): React.ReactElement {
  const [expanded, setExpanded] = useState(depth < 1);
  // L'editor resta montato anche a ramo chiuso: smontarlo butterebbe via la bozza non salvata.
  const [opened, setOpened] = useState(depth < 1);
  const editable = isDistrict(node);
  const total = districtsOf(node).reduce((sum, d) => sum + d.curiosities.length, 0);

  return (
    <div className={styles.treeNode}>
      <div className={styles.nodeRow} style={{ '--depth': depth } as CSSProperties}>
        <button
          className={styles.toggle}
          onClick={() => { setExpanded(!expanded); setOpened(true); }}
          aria-label={expanded ? 'Comprimi' : 'Espandi'}
        >
          {expanded ? '▼' : '▶'}
        </button>
        <button className={styles.nodeName} onClick={() => { setExpanded(!expanded); setOpened(true); }}>
          {node.name}
        </button>
        <span className={styles.count}>{total} curiosità</span>
      </div>
      {editable && opened && (
        <div hidden={!expanded}>
          <LeafEditor node={node} depth={depth} />
        </div>
      )}
      {!editable && opened && (
        <div hidden={!expanded}>
          {[...node.children]
            .filter((child) => child.locationLevel !== 'location')
            .sort(bySortOrder)
            .map((child) => <CuriosityNode key={child._id} node={child} depth={depth + 1} />)}
        </div>
      )}
    </div>
  );
}

export default function LocationCuriosities() {
  const { data: hierarchy, isLoading, error } = useLocationHierarchy();
  const tree = [...(hierarchy?.tree ?? [])].sort(bySortOrder);

  return (
    <ManagementLayout>
      <Head>
        <title>Curiosità · Ten Penny Novels</title>
      </Head>

      <div className={styles.page}>
        <header className={styles.header}>
          <h1>Curiosità</h1>
          <p>La «Cabinet of Curiosities» di ogni location (max 10), per ora solo sui distretti.</p>
        </header>

        {error ? (
          <p className={styles.empty}>Errore nel caricamento delle location.</p>
        ) : isLoading ? (
          <p className={styles.loading}>Caricamento...</p>
        ) : tree.length === 0 ? (
          <p className={styles.empty}>Nessuna location.</p>
        ) : (
          <div className={styles.treeContainer}>
            {tree.map((node) => (
              <CuriosityNode key={node._id} node={node} depth={0} />
            ))}
          </div>
        )}
      </div>
    </ManagementLayout>
  );
}
