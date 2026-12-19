/**
 * Quali padri si possono proporre per una location: stesse regole del backend
 * (`core/location/utils/hierarchyRules.ts`), che resta l'autorità. Qui serve solo a non offrire scelte rifiutate.
 */
import type { LocationLevel } from '@/types/api/Location';

const RANK: Record<LocationLevel, number> = { root: 0, district: 1, quartiere: 2, location: 3 };

interface ParentCandidate {
  _id: string;
  locationLevel: LocationLevel;
  parentLocation?: string | null;
}

export function canBeParent(parentLevel: LocationLevel, childLevel: LocationLevel): boolean {
  return RANK[parentLevel] < RANK[childLevel];
}

/** Id di `nodeId` e di tutti i suoi discendenti (non si può spostare un nodo dentro di loro). */
export function descendantIds(nodeId: string, all: ParentCandidate[]): Set<string> {
  const out = new Set<string>([nodeId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const l of all) {
      if (l.parentLocation && out.has(l.parentLocation) && !out.has(l._id)) {
        out.add(l._id);
        grew = true;
      }
    }
  }
  return out;
}
