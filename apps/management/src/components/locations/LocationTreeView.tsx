/**
 * LocationTreeView - Visualizzazione gerarchica delle location
 *
 * Mostra l'albero delle location con livelli root → district → location.
 * Supporta: espansione/collasso, azioni (modifica, figlio, elimina) e riordino dei fratelli con ▲▼.
 */

import { locationImageSrc } from '@/lib/utils/locationImage';
import React, { useState, type CSSProperties } from 'react';
import classNames from 'classnames';
import styles from '@/styles/components/LocationTreeView.module.scss';
import { moveSibling, sortedSiblings, type MoveDirection } from '@/lib/locationOrder';
import type { LocationTreeNode } from '@/types/api/Location';

interface LocationTreeViewProps {
  tree: LocationTreeNode[];
  onEditLocation: (locationId: string) => void;
  onCreateChild: (parentId: string, parentLevel: string) => void;
  onDeleteLocation: (locationId: string, locationName: string) => void;
  /** Nuovo ordine completo dei figli di `parentId` (null = radici). */
  onReorder: (parentId: string | null, orderedIds: string[]) => void;
  /** Con un filtro attivo: id da mostrare (corrispondenze e antenati) e id che corrispondono. */
  filter?: { shown: Set<string>; matching: Set<string> } | null;
}

function LocationLevelBadge({ level }: { level: string }) {
  const config: Record<string, { label: string; className: string }> = {
    root: { label: 'Root', className: styles.badgeRoot },
    district: { label: 'Distretto', className: styles.badgeDistrict },
    quartiere: { label: 'Quartiere', className: styles.badgeDistrict },
    location: { label: 'Location', className: styles.badgeLocation },
  };
  const { label, className } = config[level] || { label: level, className: '' };
  return <span className={classNames(styles.badge, className)}>{label}</span>;
}

interface TreeNodeProps {
  node: LocationTreeNode;
  depth: number;
  onEdit: (id: string) => void;
  onCreateChild: (parentId: string, parentLevel: string) => void;
  onDelete: (id: string, name: string) => void;
  /** Fratelli (stesso padre), compreso il nodo stesso, e padre: servono ai comandi di ordine. */
  siblings: LocationTreeNode[];
  parentId: string | null;
  onReorder: (parentId: string | null, orderedIds: string[]) => void;
  filter: { shown: Set<string>; matching: Set<string> } | null;
}

function TreeNode({ node, depth, onEdit, onCreateChild, onDelete, siblings, parentId, onReorder, filter }: TreeNodeProps) {
  const [expandedState, setExpanded] = useState(depth < 2);
  // Con un filtro si apre tutto: la corrispondenza può stare a qualunque profondità.
  const expanded = filter ? true : expandedState;
  const shownChildren = (node.children ?? []).filter((c) => !filter || filter.shown.has(c._id));
  const hasChildren = shownChildren.length > 0;
  const isContext = !!filter && !filter.matching.has(node._id);
  const canHaveChildren = node.locationLevel !== 'location';
  const ordered = sortedSiblings(siblings);
  const position = ordered.findIndex((s) => s._id === node._id);
  const canReorder = siblings.length > 1;

  const move = (direction: MoveDirection): void => {
    const next = moveSibling(siblings, node._id, direction);
    if (next) onReorder(parentId, next);
  };

  return (
    <div className={styles.treeNode}>
      <div
        className={classNames(styles.nodeRow, {
          [styles.hidden]: !node.visible,
          [styles.private]: node.private,
          [styles.context]: isContext
        })}
        style={{ '--depth': depth } as CSSProperties}
      >
        {/* Expand/collapse toggle */}
        <button
          className={styles.expandToggle}
          onClick={() => setExpanded(!expandedState)}
          disabled={!hasChildren || !!filter}
          aria-label={expanded ? 'Comprimi' : 'Espandi'}
        >
          {hasChildren ? (expanded ? '▼' : '▶') : '·'}
        </button>

        {/* Node info */}
        <button type="button" className={styles.nodeInfo} onClick={() => onEdit(node._id)}>
          {locationImageSrc(node.imageUrl, node.image) && (
            <img src={locationImageSrc(node.imageUrl, node.image)} alt="" className={styles.nodeThumb} />
          )}
          <span className={styles.nodeName}>{node.name}</span>
          <LocationLevelBadge level={node.locationLevel} />
          {!node.visible && <span className={styles.tagHidden}>Nascosta</span>}
          {node.private && <span className={styles.tagPrivate}>Privata</span>}
          {node.currentOccupants > 0 && (
            <span className={styles.occupants}>
              {node.currentOccupants} presente{node.currentOccupants !== 1 ? 'i' : ''}
            </span>
          )}
        </button>

        {/* Actions */}
        <div className={styles.nodeActions}>
          {canReorder && (
            <>
              <button
                className={styles.actionBtn}
                onClick={() => move('up')}
                disabled={position <= 0}
                title="Sposta su"
                aria-label={`Sposta ${node.name} su`}
              >
                ▲
              </button>
              <button
                className={styles.actionBtn}
                onClick={() => move('down')}
                disabled={position === ordered.length - 1}
                title="Sposta giù"
                aria-label={`Sposta ${node.name} giù`}
              >
                ▼
              </button>
            </>
          )}
          <button
            className={styles.actionBtn}
            onClick={() => onEdit(node._id)}
            title="Modifica"
          >
            Modifica
          </button>
          {canHaveChildren && (
            <button
              className={styles.actionBtn}
              onClick={() => onCreateChild(node._id, node.locationLevel)}
              title="Aggiungi sotto-location"
            >
              + Figlio
            </button>
          )}
          <button
            className={classNames(styles.actionBtn, styles.deleteBtn)}
            onClick={() => onDelete(node._id, node.name)}
            title="Elimina"
          >
            Elimina
          </button>
        </div>
      </div>

      {/* Children */}
      {expanded && hasChildren && (
        <div className={styles.nodeChildren}>
          {sortedSiblings(node.children).filter((child) => !filter || filter.shown.has(child._id)).map(child => (
            <TreeNode
              key={child._id}
              node={child}
              depth={depth + 1}
              onEdit={onEdit}
              onCreateChild={onCreateChild}
              onDelete={onDelete}
              siblings={node.children}
              parentId={node._id}
              onReorder={onReorder}
              filter={filter}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function LocationTreeView({
  tree,
  onEditLocation,
  onCreateChild,
  onDeleteLocation,
  onReorder,
  filter = null
}: LocationTreeViewProps): React.ReactElement {
  if (!tree || tree.length === 0) {
    return (
      <div className={styles.emptyState}>
        <p>Nessuna location trovata.</p>
        <p>Crea la prima location usando il pulsante in alto.</p>
      </div>
    );
  }

  return (
    <div className={styles.treeContainer}>
      {sortedSiblings(tree).filter((node) => !filter || filter.shown.has(node._id)).map(node => (
        <TreeNode
          key={node._id}
          node={node}
          depth={0}
          onEdit={onEditLocation}
          onCreateChild={onCreateChild}
          onDelete={onDeleteLocation}
          siblings={tree}
          parentId={null}
          onReorder={onReorder}
          filter={filter}
        />
      ))}
    </div>
  );
}
