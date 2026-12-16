/**
 * Riordino dei fratelli di una location (zone dentro Londra, quartieri dentro una zona,
 * location dentro un quartiere). La lista inviata deve essere ESATTAMENTE l'insieme dei figli
 * del padre, senza doppioni: un elenco parziale lascerebbe `sortOrder` duplicati e l'ordine
 * dipenderebbe dal nome, come se non fosse mai stato impostato.
 */
export function validateReorder(siblingIds: readonly string[], orderedIds: readonly unknown[]): string | null {
  if (orderedIds.length === 0) return 'Lista orderedIds richiesta';
  if (!orderedIds.every((id): id is string => typeof id === 'string')) return 'orderedIds deve contenere solo id';
  const ordered = orderedIds as string[];
  if (new Set(ordered).size !== ordered.length) return 'orderedIds contiene doppioni';
  const siblings = new Set(siblingIds);
  if (ordered.length !== siblings.size || !ordered.every((id) => siblings.has(id))) {
    return 'orderedIds deve contenere tutte e sole le location dello stesso padre';
  }
  return null;
}
