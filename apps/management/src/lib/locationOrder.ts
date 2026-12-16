/**
 * Riordino dei fratelli nell'albero delle location (zone, quartieri, location).
 * Funzioni pure: l'autorità è il backend (`PUT /admin/locations/reorder`), che accetta solo
 * l'elenco completo dei figli di un padre.
 */
import type { LocationTreeNode } from '@/types/api/Location';

export type MoveDirection = 'up' | 'down';

const bySortOrder = (a: LocationTreeNode, b: LocationTreeNode): number => a.sortOrder - b.sortOrder;

/** Fratelli nell'ordine mostrato (senza modificare l'array ricevuto). */
export function sortedSiblings(siblings: readonly LocationTreeNode[]): LocationTreeNode[] {
  return [...siblings].sort(bySortOrder);
}

/** Nuovo elenco di id dopo aver spostato `id` di un posto; `null` se è già al limite. */
export function moveSibling(siblings: readonly LocationTreeNode[], id: string, direction: MoveDirection): string[] | null {
  const ids = sortedSiblings(siblings).map((s) => s._id);
  const from = ids.indexOf(id);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  [ids[from], ids[to]] = [ids[to] as string, ids[from] as string];
  return ids;
}

/** Applica l'ordine ai figli di `parentId` (null = radici), con `sortOrder` = posizione. */
export function applyOrder(tree: LocationTreeNode[], parentId: string | null, orderedIds: readonly string[]): LocationTreeNode[] {
  const reorder = (nodes: LocationTreeNode[]): LocationTreeNode[] =>
    orderedIds
      .map((id, index) => {
        const node = nodes.find((n) => n._id === id);
        return node ? { ...node, sortOrder: index } : null;
      })
      .filter((n): n is LocationTreeNode => n !== null);

  if (parentId === null) return reorder(tree);
  return tree.map((node) => {
    if (node._id === parentId) return { ...node, children: reorder(node.children) };
    return node.children.length > 0 ? { ...node, children: applyOrder(node.children, parentId, orderedIds) } : node;
  });
}
