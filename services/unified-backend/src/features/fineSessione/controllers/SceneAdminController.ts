import { Request, Response } from 'express';
import { isValidObjectId } from '@shared/utils/validation';
import { errorResponse, getRequestId, listResponse, successResponse } from '@shared/utils/apiResponse';
import { auditLogger } from '@modules/admin/utils/auditLogger';
import { logger } from '@modules/game/logger';
import { SceneSplitError, SceneSplitService } from '../services/SceneSplitService';

const MAX_SPLIT_MESSAGES = 2000;

function fail(req: Request, res: Response, error: unknown, what: string): void {
  if (error instanceof SceneSplitError) {
    res.status(error.status).json(errorResponse(error.message, error.code, undefined, error.status, getRequestId(req)));
    return;
  }
  logger.error(`[ChatScene] ${what} fallito`, { error });
  res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
}

const invalidId = (req: Request, res: Response): void => {
  res.status(400).json(errorResponse('ID scena non valido', 'INVALID_SCENE_ID', undefined, 400, getRequestId(req)));
};

export class SceneAdminController {
  /** GET /admin/chat-scenes?page&limit&search */
  static async list(req: Request, res: Response): Promise<void> {
    try {
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '25'), 10) || 25));
      const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : undefined;
      const { list, total } = await SceneSplitService.list({ page, pageSize, ...(search ? { search } : {}) });
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      res.json(listResponse(list, { currentPage: page, pageSize, totalItems: total, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'elenco scene');
    }
  }

  /** GET /admin/chat-scenes/:sceneId */
  static async detail(req: Request<{ sceneId: string }>, res: Response): Promise<void> {
    if (!isValidObjectId(req.params.sceneId)) return invalidId(req, res);
    try {
      res.json(successResponse(await SceneSplitService.detail(req.params.sceneId), undefined, getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'dettaglio scena');
    }
  }

  /** POST /admin/chat-scenes/:sceneId/split — body { messageIds: string[] } (i messaggi che passano alla scena nuova) */
  static async split(req: Request<{ sceneId: string }>, res: Response): Promise<void> {
    const { sceneId } = req.params;
    if (!isValidObjectId(sceneId)) return invalidId(req, res);
    const ids: unknown = (req.body as { messageIds?: unknown } | undefined)?.messageIds;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_SPLIT_MESSAGES || !ids.every((id) => typeof id === 'string' && isValidObjectId(id))) {
      res.status(400).json(errorResponse('Seleziona i messaggi da spostare', 'INVALID_SPLIT', undefined, 400, getRequestId(req)));
      return;
    }
    try {
      const result = await SceneSplitService.split(sceneId, ids as string[]);
      void auditLogger.logSuccess({
        action: 'CHAT_SCENE_SPLIT',
        userId: req.user?.userId || 'system',
        username: req.user?.username || 'System',
        resource: 'CHAT_SCENE',
        resourceId: sceneId,
        details: { newSceneId: result.newSceneId, movedMessages: result.moved },
      });
      res.json(successResponse(result, 'Scena divisa', getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'divisione scena');
    }
  }
}
