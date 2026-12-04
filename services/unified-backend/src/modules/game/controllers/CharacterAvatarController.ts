import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { Character } from '@core/character/models/Character';
import { isSheetMaster } from '@core/character/sheet/access';
import { CDNService } from '../../admin/services/CDNService';
import { logger } from '../logger';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';

// memoryStorage bufferizza l'intero file in RAM: senza un tetto un upload
// molto grande può esaurire la memoria del processo (typescript:S5693).
// 10MB come CDNController — un avatar/ritratto reale non lo supera mai.
const MAX_AVATAR_SIZE = 10 * 1024 * 1024;

/** `avatar` = miniatura (anagrafica, chat, presenti); `profileImage` = ritratto grande della scheda */
const IMAGE_SLOTS = ['avatar', 'profileImage'] as const;

export const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_SIZE },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Tipo file non supportato: ${file.mimetype}`));
    }
  }
});

/** Una foto nel campo `file`: tipo sbagliato o file troppo grande sono errori di chi invia (400), non del server */
export function singleImage(req: Request, res: Response, next: NextFunction): void {
  uploadAvatar.single('file')(req, res, (error: unknown) => {
    if (!error) return next();
    const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
      ? 'La foto supera i 10 MB'
      : 'Carica una foto JPG, PNG, WebP o GIF';
    res.status(400).json(errorResponse(message, 'INVALID_FILE', undefined, 400, getRequestId(req)));
  });
}

/**
 * Upload avatar o immagine profilo dalla scheda personaggio (owner o master),
 * scelti con `?slot=`; senza slot la foto va in entrambi.
 * Riusa CDNService (stesso storage del pannello gestione, type "characters"),
 * ma con auth di gioco invece del gate admin — un giocatore normale non ha
 * accesso a /admin/cdn/upload, che richiede permessi da staff.
 */
export class CharacterAvatarController {
  static async uploadAvatar(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    try {
      const { characterId } = req.params;
      const userId = req.user!.userId;
      const file = req.file;

      if (!file) {
        res.status(400).json(errorResponse('Nessun file fornito', 'NO_FILE', undefined, 400, getRequestId(req)));
        return;
      }

      const requested = req.query.slot;
      const slot = IMAGE_SLOTS.find((name) => name === requested);
      if (requested !== undefined && !slot) {
        res.status(400).json(errorResponse('Tipo di immagine non valido', 'VALIDATION_ERROR', undefined, 400, getRequestId(req)));
        return;
      }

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

      const result = await CDNService.processAndUpload(file, 'characters', characterId);

      for (const field of slot ? [slot] : IMAGE_SLOTS) character[field] = result.url;
      await character.save();

      logger.info('Character image uploaded', { characterId, slot: slot ?? 'both', url: result.url, size: result.size });

      res.status(201).json(successResponse(result, 'Immagine caricata con successo', getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error uploading character avatar:', error);
      const message = error instanceof Error ? error.message : 'Errore durante il caricamento';
      res.status(500).json(errorResponse(message, 'AVATAR_UPLOAD_ERROR', undefined, 500, getRequestId(req)));
    }
  }
}
