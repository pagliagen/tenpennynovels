/**
 * Regole della gerarchia delle location (root → district → quartiere → location).
 *
 * Il padre deve stare su un livello più alto del figlio (non per forza quello subito sopra: oggi una
 * location può stare sotto un distretto). Senza queste regole il gestionale permetteva di mettere un
 * distretto dentro una sua location o un nodo dentro un suo discendente: l'albero perdeva i rami.
 */

export type LocationLevel = 'root' | 'district' | 'quartiere' | 'location';

export const LEVEL_RANK: Record<LocationLevel, number> = { root: 0, district: 1, quartiere: 2, location: 3 };

export const LEVEL_LABEL: Record<LocationLevel, string> = {
  root: 'root',
  district: 'distretto',
  quartiere: 'quartiere',
  location: 'location'
};

export function isLocationLevel(value: unknown): value is LocationLevel {
  return typeof value === 'string' && value in LEVEL_RANK;
}

/** `null` se va bene, altrimenti il motivo (in italiano). */
export function validateParentLevel(childLevel: LocationLevel, parentLevel: LocationLevel | null): string | null {
  if (childLevel === 'root') {
    return parentLevel ? 'Una root non può avere un padre' : null;
  }
  if (!parentLevel) return null; // senza padre resta consentito: il gestionale lo propone come «nessun padre»
  if (LEVEL_RANK[parentLevel] >= LEVEL_RANK[childLevel]) {
    return `Un ${LEVEL_LABEL[childLevel]} non può stare dentro un ${LEVEL_LABEL[parentLevel]}: il padre deve avere un livello più alto`;
  }
  return null;
}

/** Se cambia livello, i figli devono restare sotto di lui. */
export function validateChildrenLevels(level: LocationLevel, childLevels: LocationLevel[]): string | null {
  const bad = childLevels.find(child => LEVEL_RANK[child] <= LEVEL_RANK[level]);
  if (!bad) return null;
  return `Ha sotto-location di livello ${LEVEL_LABEL[bad]}: non può diventare ${LEVEL_LABEL[level]}. Sposta prima i figli`;
}

/** Mettere `nodeId` sotto `newParentId` crea un ciclo se `newParentId` è `nodeId` o un suo discendente. */
export function wouldCreateCycle(
  nodeId: string,
  newParentId: string | null,
  parentOf: ReadonlyMap<string, string | null>
): boolean {
  const seen = new Set<string>();
  let cursor: string | null = newParentId;
  while (cursor) {
    if (cursor === nodeId) return true;
    if (seen.has(cursor)) return true; // ciclo già presente nei dati: meglio non peggiorarlo
    seen.add(cursor);
    cursor = parentOf.get(cursor) ?? null;
  }
  return false;
}
