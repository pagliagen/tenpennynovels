/**
 * Funzioni pure per le pagine di pericolosità, avvisi e curiosità delle location.
 * Lavorano sull'albero di `GET /admin/locations/hierarchy`; l'autorità resta il backend.
 */
import type { LocationDescriptivePatch, LocationTreeNode } from '@/types/api/Location';

export interface LocationRow {
  _id: string;
  name: string;
  locationLevel: string;
  /** Percorso dei padri, es. «Londra › Westminster». Vuoto per una radice. */
  path: string;
  dangerLevel: string;
  notice: string;
}

const bySortOrder = (a: LocationTreeNode, b: LocationTreeNode): number => a.sortOrder - b.sortOrder;

/** Tutte le location dell'albero in ordine di visita (padre prima dei figli). */
export function flattenLocations(tree: readonly LocationTreeNode[], parents: readonly string[] = []): LocationRow[] {
  return [...tree].sort(bySortOrder).flatMap((node) => [
    {
      _id: node._id,
      name: node.name,
      locationLevel: node.locationLevel,
      path: parents.join(' › '),
      dangerLevel: node.dangerLevel,
      notice: node.notice
    },
    ...flattenLocations(node.children, [...parents, node.name])
  ]);
}

/** Copia dell'albero con `patch` applicato al nodo `id` (gli altri nodi restano gli stessi oggetti). */
export function patchNode(tree: LocationTreeNode[], id: string, patch: LocationDescriptivePatch): LocationTreeNode[] {
  return tree.map((node) => {
    if (node._id === id) return { ...node, ...patch };
    return node.children.length > 0 ? { ...node, children: patchNode(node.children, id, patch) } : node;
  });
}
