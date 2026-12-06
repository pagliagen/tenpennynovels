import type { Request } from 'express';
import { getSocketIO } from '@modules/game/websocket/socketInstance';

export const INVENTORY_UPDATED_EVENT = 'character_inventory_updated';

/**
 * Avvisa il giocatore (room personale `character_<id>`) che il suo inventario è
 * cambiato per mano di altri: cessione ricevuta o correzione di un master.
 * Chi agisce sul proprio inventario non va avvisato: invalida già da sé.
 *
 * `req.app.get('io')` non è mai valorizzato: l'istanza vera è nel singleton
 * `getSocketIO()` (vedi ConfrontationController).
 */
export function notifyInventoryChanged(req: Request, targetCharacterId: string): void {
  if (targetCharacterId === req.character?.characterId) return;
  getSocketIO()?.to(`character_${targetCharacterId}`).emit(INVENTORY_UPDATED_EVENT, { characterId: targetCharacterId });
}
