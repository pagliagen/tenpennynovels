import { Request, Response } from 'express';
import { Types } from 'mongoose';

import { Character } from '@core/character/models/Character';
import { resolveSheetViewer, sheetCapabilities } from '@core/character/sheet/access';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';

import { CDNService } from '../../admin/services/CDNService';
import { logger } from '../logger';
import { MAX_OUTFITS, outfitSchema } from '../utils/outfitInput';

type OutfitParams = { characterId: string; outfitId: string };

function fail(req: Request<any>, res: Response, status: number, message: string, code: string): void {
  res.status(status).json(errorResponse(message, code, undefined, status, getRequestId(req)));
}

/** Il personaggio, se chi chiede può gestirne il guardaroba; altrimenti ha già risposto */
async function loadManaged(req: Request<any>, res: Response) {
  const { characterId } = req.params as OutfitParams;
  if (!Types.ObjectId.isValid(characterId)) {
    fail(req, res, 404, 'Personaggio non trovato', 'CHARACTER_NOT_FOUND');
    return null;
  }
  const character = await Character.findById(characterId).select('userId playerStatus wardrobe activeOutfitId avatar profileImage');
  if (!character) {
    fail(req, res, 404, 'Personaggio non trovato', 'CHARACTER_NOT_FOUND');
    return null;
  }
  const viewer = resolveSheetViewer(character.userId, req.user!.userId, req.character);
  if (!sheetCapabilities(viewer, character.playerStatus).manageWardrobe) {
    fail(req, res, 403, 'Accesso negato', 'ACCESS_DENIED');
    return null;
  }
  return character;
}

const findOutfit = (character: { wardrobe?: Array<{ _id: unknown; imageUrl: string }> }, outfitId: string) =>
  character.wardrobe?.find((outfit) => String(outfit._id) === outfitId);

/** La foto sparisce solo se nessun abito né ritratto la usa ancora (il nome file è l'hash del contenuto) */
async function dropImageIfUnused(characterId: string, url: string): Promise<void> {
  try {
    const stillUsed = await Character.exists({
      _id: characterId,
      $or: [{ 'wardrobe.imageUrl': url }, { avatar: url }, { profileImage: url }]
    });
    const filename = url.split('/').pop();
    if (!stillUsed && filename) await CDNService.deleteImage('characters', characterId, filename);
  } catch (error: unknown) {
    logger.warn('Outfit image not deleted', { characterId, url, error: (error as Error).message });
  }
}

function audit(req: Request<any>, action: string, characterId: string, outfitId: string): void {
  logger.info(`Wardrobe ${action}`, { characterId, outfitId, byUserId: req.user!.userId, byCharacterId: req.character?.characterId });
}

export class CharacterWardrobeController {
  /** Crea (senza outfitId) o modifica un abito; la foto è obbligatoria solo alla creazione */
  static async save(req: Request, res: Response): Promise<void> {
    try {
      const character = await loadManaged(req, res);
      if (!character) return;
      const { characterId, outfitId } = req.params as OutfitParams;

      const input = outfitSchema.safeParse(req.body ?? {});
      if (!input.success) {
        fail(req, res, 400, input.error.issues[0]!.message, 'VALIDATION_ERROR');
        return;
      }
      const existing = outfitId ? findOutfit(character, outfitId) : undefined;
      if (outfitId && !existing) {
        fail(req, res, 404, 'Abito non trovato', 'OUTFIT_NOT_FOUND');
        return;
      }
      if (!outfitId && !req.file) {
        fail(req, res, 400, 'La foto è obbligatoria', 'NO_FILE');
        return;
      }
      if (!outfitId && (character.wardrobe?.length ?? 0) >= MAX_OUTFITS) {
        fail(req, res, 409, `Il guardaroba è pieno (massimo ${MAX_OUTFITS} abiti)`, 'WARDROBE_FULL');
        return;
      }

      const imageUrl = req.file
        ? (await CDNService.processAndUpload(req.file, 'characters', characterId)).url
        : existing!.imageUrl;

      if (existing) {
        await Character.updateOne(
          { _id: characterId, 'wardrobe._id': outfitId },
          { $set: { 'wardrobe.$.name': input.data.name, 'wardrobe.$.description': input.data.description, 'wardrobe.$.imageUrl': imageUrl } }
        );
        if (existing.imageUrl !== imageUrl) await dropImageIfUnused(characterId, existing.imageUrl);
        audit(req, 'updated', characterId, outfitId);
      } else {
        const _id = new Types.ObjectId();
        // Il tetto sta nel filtro: due invii insieme non lo superano
        const pushed = await Character.updateOne(
          { _id: characterId, [`wardrobe.${MAX_OUTFITS - 1}`]: { $exists: false } },
          { $push: { wardrobe: { _id, ...input.data, imageUrl } } }
        );
        if (!pushed.modifiedCount) {
          await dropImageIfUnused(characterId, imageUrl);
          fail(req, res, 409, `Il guardaroba è pieno (massimo ${MAX_OUTFITS} abiti)`, 'WARDROBE_FULL');
          return;
        }
        // Il primo abito si indossa da sé
        if (!character.wardrobe?.length) await Character.updateOne({ _id: characterId }, { $set: { activeOutfitId: _id } });
        audit(req, 'created', characterId, String(_id));
      }

      res.status(existing ? 200 : 201).json(successResponse({}, 'Guardaroba aggiornato', getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error saving outfit:', error);
      fail(req, res, 500, 'Impossibile salvare l\'abito', 'WARDROBE_SAVE_ERROR');
    }
  }

  static async wear(req: Request, res: Response): Promise<void> {
    try {
      const character = await loadManaged(req, res);
      if (!character) return;
      const { characterId, outfitId } = req.params as OutfitParams;
      if (!findOutfit(character, outfitId)) {
        fail(req, res, 404, 'Abito non trovato', 'OUTFIT_NOT_FOUND');
        return;
      }
      await Character.updateOne({ _id: characterId }, { $set: { activeOutfitId: outfitId } });
      audit(req, 'worn', characterId, outfitId);
      res.status(200).json(successResponse({}, 'Abito indossato', getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error wearing outfit:', error);
      fail(req, res, 500, 'Impossibile indossare l\'abito', 'WARDROBE_WEAR_ERROR');
    }
  }

  static async remove(req: Request, res: Response): Promise<void> {
    try {
      const character = await loadManaged(req, res);
      if (!character) return;
      const { characterId, outfitId } = req.params as OutfitParams;
      const outfit = findOutfit(character, outfitId);
      if (!outfit) {
        fail(req, res, 404, 'Abito non trovato', 'OUTFIT_NOT_FOUND');
        return;
      }
      await Character.updateOne({ _id: characterId }, { $pull: { wardrobe: { _id: outfitId } } });
      await Character.updateOne({ _id: characterId, activeOutfitId: outfitId }, { $set: { activeOutfitId: null } });
      await dropImageIfUnused(characterId, outfit.imageUrl);
      audit(req, 'removed', characterId, outfitId);
      res.status(200).json(successResponse({}, 'Abito rimosso', getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error removing outfit:', error);
      fail(req, res, 500, 'Impossibile rimuovere l\'abito', 'WARDROBE_REMOVE_ERROR');
    }
  }
}
