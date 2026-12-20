/**
 * Riferimenti di un ticket per le notifiche. I chiamanti passano due forme:
 * il documento Mongoose (`createdBy` = ObjectId piatto) o un oggetto a mano
 * (`createdBy: { characterId, characterName }`). Leggere solo la seconda faceva
 * saltare in silenzio la notifica al giocatore quando lo staff prendeva in
 * carico un ticket (2026-12-20).
 */
interface TicketLike {
  _id?: unknown;
  ticketNumber?: string;
  createdBy?: unknown;
}

export function characterIdOf(ticket: TicketLike): string | undefined {
  const by = ticket.createdBy as { characterId?: unknown } | null | undefined;
  if (by && typeof by === 'object' && 'characterId' in by && by.characterId) {
    return String(by.characterId);
  }
  return by ? String(by) : undefined;
}

export function ticketNumberOf(ticket: TicketLike): string {
  if (ticket.ticketNumber) return ticket.ticketNumber;
  return ticket._id ? String(ticket._id).slice(-6).toUpperCase() : '';
}
