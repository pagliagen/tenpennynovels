/**
 * Configurazioni che hanno una propria pagina di gestione e NON si toccano dall'editor generico:
 * quell'editor fa solo `PATCH value`, senza validazione (un reparto sbagliato in una categoria ticket
 * la faceva comparire nel menu del giocatore e poi rifiutava il ticket) e con un permesso che non c'entra
 * (`system.broadcast_messages`).
 */
const MANAGED_ELSEWHERE: { prefix: string; where: string }[] = [
  { prefix: 'ticket_category_', where: 'dalla pagina «Categorie ticket» (Supporto)' },
];

export function managedElsewhere(configKey: string): { where: string } | null {
  const hit = MANAGED_ELSEWHERE.find((m) => configKey.startsWith(m.prefix));
  return hit ? { where: hit.where } : null;
}

/** Filtro Mongo che esclude le voci gestite altrove dall'elenco generico. */
export const EXCLUDE_MANAGED_ELSEWHERE = {
  configKey: { $not: new RegExp(`^(${MANAGED_ELSEWHERE.map((m) => m.prefix).join('|')})`) },
};
