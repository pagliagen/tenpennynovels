import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { AiGatewayError } from '@core/ai';
import { errorResponse, getRequestId, successResponse } from '@shared/utils/apiResponse';
import { logger } from '@shared/utils/logger';
import { CharacterNotFoundError, CharacterNotPendingError, getStoredReview, reviewCharacter } from '../services/CharacterReviewService';

export class CharacterReviewController {
  /** GET /admin/character-review/:characterId — l'ultima analisi salvata (o `null`), senza chiamare il modello. */
  static async get(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    const { characterId } = req.params;
    if (!mongoose.isValidObjectId(characterId)) {
      res.status(400).json(errorResponse('Id personaggio non valido', 'VALIDATION_ERROR', undefined, 400, getRequestId(req)));
      return;
    }
    try {
      res.json(successResponse({ review: await getStoredReview(characterId) }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('[CharacterReview] lettura fallita', { error, characterId });
      res.status(500).json(errorResponse('Errore interno', 'INTERNAL_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /** POST /admin/character-review/:characterId — analizza con il modello e salva. */
  static async run(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    const { characterId } = req.params;
    if (!mongoose.isValidObjectId(characterId)) {
      res.status(400).json(errorResponse('Id personaggio non valido', 'VALIDATION_ERROR', undefined, 400, getRequestId(req)));
      return;
    }
    try {
      res.json(successResponse({ review: await reviewCharacter(characterId) }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      if (error instanceof CharacterNotFoundError) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      if (error instanceof CharacterNotPendingError) {
        res.status(409).json(errorResponse(error.message, 'CHARACTER_NOT_PENDING', undefined, 409, getRequestId(req)));
        return;
      }
      if (error instanceof AiGatewayError) {
        res.status(error.status).json(errorResponse(error.userMessage, 'AI_UNAVAILABLE', undefined, error.status, getRequestId(req)));
        return;
      }
      logger.error('[CharacterReview] analisi fallita', { error, characterId });
      res.status(500).json(errorResponse('Errore interno', 'INTERNAL_ERROR', undefined, 500, getRequestId(req)));
    }
  }
}
