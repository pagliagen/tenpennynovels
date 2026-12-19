/**
 * Filtro dell'albero delle location dalle card in alto (Visibili, Occupanti, Con Chat, Con Shop).
 * Funzioni pure. Un filtro mostra le location che corrispondono e, per non perdere il contesto,
 * i loro antenati (che non corrispondono: si mostrano attenuati).
 */
import type { LocationTreeNode } from '@/types/api/Location';

export type LocationFilter = 'all' | 'visible' | 'occupied' | 'chat' | 'shop';

export const FILTER_LABELS: Record<LocationFilter, string> = {
  all: 'Totali',
  visible: 'Visibili',
  occupied: 'Con occupanti',
  chat: 'Con Chat',
  shop: 'Con Shop'
};

export function matchesFilter(node: LocationTreeNode, filter: LocationFilter): boolean {
  switch (filter) {
    case 'all': return true;
    case 'visible': return node.visible;
    case 'occupied': return node.currentOccupants > 0;
    case 'chat': return node.chat;
    case 'shop': return node.shop;
  }
}

export interface FilteredTree {
  /** Id da mostrare (corrispondenze e antenati); `null` = nessun filtro, si mostra tutto. */
  shown: Set<string> | null;
  /** Id che corrispondono davvero. */
  matching: Set<string>;
}

export function filterTree(tree: readonly LocationTreeNode[], filter: LocationFilter): FilteredTree {
  if (filter === 'all') return { shown: null, matching: new Set() };
  const shown = new Set<string>();
  const matching = new Set<string>();
  const visit = (node: LocationTreeNode): boolean => {
    const own = matchesFilter(node, filter);
    let below = false;
    for (const child of node.children ?? []) {
      if (visit(child)) below = true;
    }
    if (own) matching.add(node._id);
    if (own || below) shown.add(node._id);
    return own || below;
  };
  tree.forEach(visit);
  return { shown, matching };
}
