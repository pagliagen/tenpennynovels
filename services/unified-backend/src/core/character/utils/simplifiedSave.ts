/**
 * Quando il salvataggio di un personaggio salta la validazione completa.
 *
 * Un PNG sempre. Un PG master solo da APPROVATO e finché lo stato non cambia:
 * in bozza passa dal wizard come gli altri, e i cambi di stato devono derivare
 * i permessi e aprire la richiesta di approvazione.
 */
export function usesSimplifiedSave(character: {
  characterType: string;
  playerStatus?: string;
  isNew: boolean;
  statusModified: boolean;
}): boolean {
  if (character.characterType === 'png') return true;
  if (character.characterType !== 'pg_master') return false;
  return character.playerStatus === 'approved' && (character.isNew || !character.statusModified);
}
