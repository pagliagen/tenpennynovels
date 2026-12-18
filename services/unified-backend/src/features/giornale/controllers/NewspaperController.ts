import { Request, Response } from 'express';
import { errorResponse, getRequestId, listResponse } from '@shared/utils/apiResponse';
import { logger } from '@shared/utils/logger';
import { listActiveNews } from '../services/NewspaperService';

export class NewspaperController {
  /** GET /game/newspaper — le notizie valide adesso (max 6), le più recenti per prima. */
  static async listActive(req: Request, res: Response): Promise<void> {
    try {
      const items = await listActiveNews();
      res.json(listResponse(items, {
        currentPage: 1, pageSize: items.length, totalItems: items.length, totalPages: 1,
        hasNextPage: false, hasPreviousPage: false,
      }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('[Giornale] elenco notizie attive fallito', { error });
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }
}
