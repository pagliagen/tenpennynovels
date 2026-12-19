import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { itemImageUrl } from '../utils/itemImage';
import { Character } from '@core/character/models/Character';
import { isSheetMaster } from '@core/character/sheet/access';
import { OffGameChatService } from '@features/offGameMessages/api';
import { itemEditSchema, toFieldUpdate } from '@core/character/sheet/masterEdit';
import { CharacterInventory, Item } from '../models/Item';
import { logger } from '@modules/game/logger';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';
import { isValidObjectId } from '@shared/utils/validation';
import { isSameStack, parseQuantity, planEquip } from '../utils/inventoryRows';
import { notifyInventoryChanged } from '../utils/inventoryEvents';

/** Chi agisce sull'inventario: il proprietario o un master */
async function resolveManager(characterId: string, req: Request) {
  const character = isValidObjectId(characterId) ? await Character.findById(characterId) : null;
  if (!character) return { character: null, canManage: false };
  const isOwner = character.userId.toString() === req.user!.userId;
  return { character, canManage: isOwner || isSheetMaster(req.character) };
}

/** Salvataggio con controllo di versione: due click insieme non duplicano oggetti */
async function saveInventory(inventory: { increment(): unknown; save(): Promise<unknown>; lastUpdated?: Date }) {
  inventory.lastUpdated = new Date();
  inventory.increment();
  await inventory.save();
}

function isVersionError(error: unknown): boolean {
  return error instanceof Error && error.name === 'VersionError';
}

export class CharacterInventoryActionsController {
  /**
   * GET /characters/:characterId/inventory
   * Inventario "grezzo" (righe di CharacterInventory, non il merge legacy con lo
   * starting kit usato da GET /characters/:id?view=sheet): necessario per equip/
   * disequip/butta/cedi, che operano sull'_id della singola riga di inventario,
   * non sull'Item catalogato (i due ID sono diversi e la vista scheda non espone
   * il primo).
   */
  static async listInventory(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    try {
      const { characterId } = req.params;
      const userId = req.user!.userId;

      const character = await Character.findById(characterId);
      if (!character) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      const isOwner = character.userId.toString() === userId;
      const isMaster = isSheetMaster(req.character);
      if (!isOwner && !isMaster) {
        res.status(403).json(errorResponse('Accesso negato', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }

      const inventory = await CharacterInventory.findOne({ characterId }).lean();
      const rawItems = (inventory?.items || []).filter((entry: any) => isOwner || isMaster || entry.isVisible !== false);

      const itemIds = rawItems.map((entry: any) => entry.itemId);
      const itemDefs = await Item.find({ _id: { $in: itemIds } }).select('name description descriptionHtml category imageUrl image').lean();
      const itemDefMap = new Map(itemDefs.map((i: any) => [i._id.toString(), i]));

      interface InventoryItemView {
        inventoryItemId: string | undefined;
        itemId: string;
        name: string;
        description: string;
        category: string | undefined;
        imageUrl: string | undefined;
        quantity: number;
        isEquipped: boolean;
        isVisible: boolean;
      }

      const items: InventoryItemView[] = rawItems.map((entry: any) => {
        const def = itemDefMap.get(entry.itemId.toString());
        return {
          // _id (non il campo custom "id" del sub-schema, mai popolato in pratica):
          // è quello che CharacterInventory.items.id()/removeItem() usano davvero.
          inventoryItemId: entry._id?.toString(),
          itemId: entry.itemId.toString(),
          name: entry.customName || def?.name || 'Oggetto sconosciuto',
          description: entry.customDescription || def?.description || '',
          // Il testo ricco vale solo se non c'è una descrizione scritta dal personaggio.
          descriptionHtml: entry.customDescription ? '' : def?.descriptionHtml || '',
          category: def?.category,
          imageUrl: itemImageUrl(def),
          quantity: entry.quantity,
          isEquipped: !!entry.isEquipped,
          isVisible: entry.isVisible !== false
        };
      });

      res.json(successResponse({
        equipped: items.filter((i: InventoryItemView) => i.isEquipped),
        unequipped: items.filter((i: InventoryItemView) => !i.isEquipped)
      }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error listing character inventory:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * PATCH /characters/:characterId/inventory/:inventoryItemId
   * body: { name?, description?, quantity? } — correzione del master su una riga;
   * nome o descrizione vuoti tornano a quelli del catalogo
   */
  static async editItem(req: Request<{ characterId: string; inventoryItemId: string }>, res: Response): Promise<void> {
    try {
      const { characterId, inventoryItemId } = req.params;
      if (!isSheetMaster(req.character)) {
        res.status(403).json(errorResponse('Solo un master può modificare un oggetto', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }
      const parsed = itemEditSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json(errorResponse(parsed.error.issues[0]!.message, 'VALIDATION_ERROR', undefined, 400, getRequestId(req)));
        return;
      }

      const inventory = isValidObjectId(characterId) ? await CharacterInventory.findOne({ characterId }) : null;
      const item = inventory?.items.id(inventoryItemId);
      if (!inventory || !item) {
        res.status(404).json(errorResponse('Oggetto non trovato nell\'inventario', 'INVENTORY_ITEM_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      const { name, description, quantity } = parsed.data;
      const update = toFieldUpdate({ customName: name, customDescription: description, quantity });
      for (const [field, value] of Object.entries(update.$set)) item.set(field, value);
      for (const field of Object.keys(update.$unset)) item.set(field, undefined);
      await saveInventory(inventory);

      logger.info('Item edited by master', { characterId, byUserId: req.user!.userId, byCharacterId: req.character?.characterId, itemId: item.itemId.toString(), fields: Object.keys(parsed.data) });
      notifyInventoryChanged(req, characterId);
      res.json(successResponse({}, 'Oggetto aggiornato', getRequestId(req)));
    } catch (error: unknown) {
      if (isVersionError(error)) {
        res.status(409).json(errorResponse('L\'inventario è appena cambiato: riprova', 'INVENTORY_CONFLICT', undefined, 409, getRequestId(req)));
        return;
      }
      logger.error('Error editing inventory item:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * PATCH /characters/:characterId/inventory/:inventoryItemId/equip
   * body: { equip: boolean }
   */
  static async setEquipped(req: Request<{ characterId: string; inventoryItemId: string }>, res: Response): Promise<void> {
    try {
      const { characterId, inventoryItemId } = req.params;
      const equip = !!req.body?.equip;

      const { character, canManage } = await resolveManager(characterId, req);
      if (!character) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      if (!canManage) {
        res.status(403).json(errorResponse('Non puoi equipaggiare questi oggetti', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }

      const inventory = await CharacterInventory.findOne({ characterId });
      const item = inventory?.items.id(inventoryItemId);
      if (!inventory || !item) {
        res.status(404).json(errorResponse('Oggetto non trovato nell\'inventario', 'INVENTORY_ITEM_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      const quantity = parseQuantity(req.body?.quantity, item.quantity);
      if (quantity === null) {
        res.status(400).json(errorResponse('Quantità non valida', 'INVALID_QUANTITY', undefined, 400, getRequestId(req)));
        return;
      }

      const plan = planEquip<any>(inventory.items, item, equip, quantity);
      if (plan.kind === 'flip') {
        item.isEquipped = equip;
      } else if (plan.kind === 'split') {
        const { _id, id: _legacyId, ...copy } = item.toObject();
        item.quantity -= quantity;
        inventory.items.push({ ...copy, quantity, isEquipped: equip });
      } else if (plan.kind === 'merge') {
        plan.into.quantity += quantity;
        if (plan.removeSource) inventory.items.pull(inventoryItemId);
        else item.quantity -= quantity;
      }
      if (plan.kind !== 'none') await saveInventory(inventory);

      notifyInventoryChanged(req, characterId);
      res.json(successResponse({ inventoryItemId, isEquipped: equip, quantity }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      if (isVersionError(error)) {
        res.status(409).json(errorResponse('L\'inventario è appena cambiato: riprova', 'INVENTORY_CONFLICT', undefined, 409, getRequestId(req)));
        return;
      }
      logger.error('Error toggling item equip state:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * DELETE /characters/:characterId/inventory/:inventoryItemId
   * body: { quantity? } — "butta" un oggetto (o parte della pila)
   */
  static async discardItem(req: Request<{ characterId: string; inventoryItemId: string }>, res: Response): Promise<void> {
    try {
      const { characterId, inventoryItemId } = req.params;

      const { character, canManage } = await resolveManager(characterId, req);
      if (!character) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      if (!canManage) {
        res.status(403).json(errorResponse('Non puoi disfarti di questi oggetti', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }

      const inventory = await CharacterInventory.findOne({ characterId });
      const item = inventory?.items.id(inventoryItemId);
      if (!inventory || !item) {
        res.status(404).json(errorResponse('Oggetto non trovato nell\'inventario', 'INVENTORY_ITEM_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      const quantity = parseQuantity(req.body?.quantity, item.quantity);
      if (quantity === null) {
        res.status(400).json(errorResponse('Quantità non valida', 'INVALID_QUANTITY', undefined, 400, getRequestId(req)));
        return;
      }

      (inventory as any).removeItem(inventoryItemId, quantity);
      await saveInventory(inventory);

      logger.info('Item discarded', { characterId, by: req.character?.characterId, itemId: item.itemId.toString(), quantity });
      notifyInventoryChanged(req, characterId);
      res.json(successResponse({ discarded: true, quantity }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      if (isVersionError(error)) {
        res.status(409).json(errorResponse('L\'inventario è appena cambiato: riprova', 'INVENTORY_CONFLICT', undefined, 409, getRequestId(req)));
        return;
      }
      logger.error('Error discarding item:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * POST /characters/:characterId/inventory/:inventoryItemId/transfer
   * body: { toCharacterId, quantity }
   * Cessione istantanea a un altro personaggio (nessuna accettazione richiesta).
   */
  static async transferItem(req: Request<{ characterId: string; inventoryItemId: string }>, res: Response): Promise<void> {
    try {
      const { characterId, inventoryItemId } = req.params;
      const { toCharacterId } = req.body || {};
      const requested = req.body?.quantity ?? 1;

      if (!toCharacterId) {
        res.status(400).json(errorResponse('Destinatario mancante', 'MISSING_RECIPIENT', undefined, 400, getRequestId(req)));
        return;
      }
      if (toCharacterId === characterId) {
        res.status(400).json(errorResponse('Non puoi cedere un oggetto a te stesso', 'INVALID_RECIPIENT', undefined, 400, getRequestId(req)));
        return;
      }
      // toCharacterId must be a plain ObjectId string — reject query objects (e.g. { $ne: null })
      // before it's used as a filter value anywhere below (NoSQL injection guard)
      if (typeof toCharacterId !== 'string' || !isValidObjectId(toCharacterId)) {
        res.status(400).json(errorResponse('Destinatario non valido', 'INVALID_RECIPIENT', undefined, 400, getRequestId(req)));
        return;
      }

      const { character, canManage } = await resolveManager(characterId, req);
      if (!character) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      if (!canManage) {
        res.status(403).json(errorResponse('Non puoi cedere questi oggetti', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }

      // Una bozza non è ancora in gioco: i suoi oggetti li sposta solo il master
      if (character.playerStatus !== 'approved' && !isSheetMaster(req.character)) {
        res.status(403).json(errorResponse('Solo un personaggio approvato può cedere oggetti', 'CHARACTER_NOT_APPROVED', undefined, 403, getRequestId(req)));
        return;
      }

      const recipient = await Character.findById(toCharacterId);
      if (!recipient || recipient.playerStatus !== 'approved') {
        res.status(404).json(errorResponse('Personaggio destinatario non trovato o non approvato', 'RECIPIENT_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      const sourceInventory = await CharacterInventory.findOne({ characterId });
      const sourceItem = sourceInventory?.items.id(inventoryItemId);
      if (!sourceInventory || !sourceItem) {
        res.status(404).json(errorResponse('Oggetto non trovato nell\'inventario', 'INVENTORY_ITEM_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      const quantity = parseQuantity(requested, sourceItem.quantity);
      if (quantity === null) {
        res.status(400).json(errorResponse('Quantità insufficiente', 'INSUFFICIENT_QUANTITY', undefined, 400, getRequestId(req)));
        return;
      }

      const item = await Item.findById(sourceItem.itemId);
      if (!item) {
        res.status(404).json(errorResponse('Definizione oggetto non trovata', 'ITEM_DEFINITION_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      let recipientInventory = await CharacterInventory.findOne({ characterId: toCharacterId });
      if (!recipientInventory) {
        recipientInventory = new CharacterInventory({ characterId: toCharacterId, items: [], lastUpdated: new Date() });
      }

      // Il destinatario riceve nell'inventario, mai già equipaggiato
      const incoming = {
        itemId: sourceItem.itemId,
        quantity,
        isEquipped: false,
        condition: sourceItem.condition,
        customName: sourceItem.customName,
        customDescription: sourceItem.customDescription
      };
      const stack = recipientInventory.items.find((row: any) => isSameStack(row, incoming));

      // Prima si toglie (con controllo di versione), poi si consegna
      (sourceInventory as any).removeItem(inventoryItemId, quantity);
      await saveInventory(sourceInventory);

      if (stack) stack.quantity += quantity;
      else recipientInventory.items.push({ ...incoming, acquiredAt: new Date(), acquiredThrough: 'trade', acquiredFrom: characterId });
      recipientInventory.lastUpdated = new Date();
      try {
        await recipientInventory.save();
      } catch (error: unknown) {
        logger.error('Item removed but not delivered', { fromCharacterId: characterId, toCharacterId, itemId: sourceItem.itemId.toString(), quantity, error });
        throw error;
      }

      logger.info('Item transferred between characters', { fromCharacterId: characterId, toCharacterId, itemId: sourceItem.itemId.toString(), quantity });

      // Avviso OFF-GAME al destinatario (non blocca mai il passaggio)
      const itemLabel = sourceItem.customName || item.name;
      const fullName = (c: { name?: string; surname?: string }) => [c.name, c.surname].filter(Boolean).join(' ');
      void OffGameChatService.notifyDirect({
        fromCharacterId: character._id.toString(),
        toCharacterId: recipient._id.toString(),
        content: `${fullName(character)} ha inviato a ${fullName(recipient)}: ${quantity > 1 ? `${quantity} × ` : ''}${itemLabel}.`
      });

      notifyInventoryChanged(req, toCharacterId);
      res.json(successResponse({ transferred: true, itemName: item.name, quantity, toCharacterName: recipient.name }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      if (isVersionError(error)) {
        res.status(409).json(errorResponse('L\'inventario è appena cambiato: riprova', 'INVENTORY_CONFLICT', undefined, 409, getRequestId(req)));
        return;
      }
      logger.error('Error transferring item:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }
}
