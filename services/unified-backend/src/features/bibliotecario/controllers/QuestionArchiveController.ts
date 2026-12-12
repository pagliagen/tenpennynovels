import { Request, Response } from 'express';
import { z } from 'zod';
import { isValidObjectId } from '@shared/utils/validation';
import { errorResponse, getRequestId, listResponse, successResponse } from '@shared/utils/apiResponse';
import { auditLogger } from '@modules/admin/utils/auditLogger';
import { logger } from '@shared/utils/logger';
import { searchPublicSections } from '../../documenti/api';
import { MAX_LINKED_SECTIONS, QUESTION_ROUTES, QUESTION_STATUSES } from '../models/LibrarianQuestion';
import { MAX_ANSWER_CHARS } from '../utils/questionKey';
import { QuestionArchive, QuestionArchiveError } from '../services/QuestionArchive';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  limit: z.coerce.number().int().min(1).max(100).catch(25),
  status: z.enum(QUESTION_STATUSES).optional().catch(undefined),
  route: z.enum(QUESTION_ROUTES).optional().catch(undefined),
  scope: z.string().max(40).optional(),
  search: z.string().max(120).optional(),
  sort: z.enum(['recent', 'frequent']).catch('recent'),
});

const reviewBody = z.object({
  status: z.enum(QUESTION_STATUSES).optional(),
  correctedAnswer: z.string().max(MAX_ANSWER_CHARS).optional(),
  linkedSections: z.array(z.object({ documentId: z.string().refine(isValidObjectId), slug: z.string().min(1).max(160) })).max(MAX_LINKED_SECTIONS).optional(),
}).refine((b) => b.status !== undefined || b.correctedAnswer !== undefined || b.linkedSections !== undefined, { message: 'Niente da aggiornare' });

const fail = (req: Request, res: Response, error: unknown, what: string): void => {
  if (error instanceof QuestionArchiveError) {
    res.status(error.status).json(errorResponse(error.message, error.code, undefined, error.status, getRequestId(req)));
    return;
  }
  logger.error(`[Bibliotecario] ${what} fallito`, { error });
  res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
};

const invalidId = (req: Request, res: Response): void => {
  res.status(400).json(errorResponse('ID domanda non valido', 'INVALID_QUESTION_ID', undefined, 400, getRequestId(req)));
};

export class QuestionArchiveController {
  /** GET /admin/librarian-questions?page&limit&status&route&scope&search&sort */
  static async list(req: Request, res: Response): Promise<void> {
    try {
      const q = listQuery.parse(req.query);
      const { rows, total } = await QuestionArchive.list({
        page: q.page, pageSize: q.limit, sort: q.sort,
        ...(q.status ? { status: q.status } : {}),
        ...(q.route ? { route: q.route } : {}),
        ...(q.scope !== undefined ? { scope: q.scope } : {}),
        ...(q.search ? { search: q.search } : {}),
      });
      const totalPages = Math.max(1, Math.ceil(total / q.limit));
      res.json(listResponse(rows, { currentPage: q.page, pageSize: q.limit, totalItems: total, totalPages, hasNextPage: q.page < totalPages, hasPreviousPage: q.page > 1 }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'elenco domande');
    }
  }

  /** GET /admin/librarian-questions/stats */
  static async stats(req: Request, res: Response): Promise<void> {
    try {
      res.json(successResponse(await QuestionArchive.stats(), undefined, getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'conteggi domande');
    }
  }

  /** GET /admin/librarian-questions/sections?search= — sezioni pubbliche da collegare a una domanda */
  static async sections(req: Request, res: Response): Promise<void> {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 80) : '';
      res.json(successResponse(await searchPublicSections(search), undefined, getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'ricerca sezioni');
    }
  }

  /** PATCH /admin/librarian-questions/:id — body { status?, correctedAnswer? } */
  static async review(req: Request<{ id: string }>, res: Response): Promise<void> {
    const { id } = req.params;
    if (!isValidObjectId(id)) return invalidId(req, res);
    const body = reviewBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json(errorResponse('Valutazione non valida', 'INVALID_REVIEW', undefined, 400, getRequestId(req)));
      return;
    }
    try {
      const updated = await QuestionArchive.review(id, {
        ...(body.data.status ? { status: body.data.status } : {}),
        ...(body.data.correctedAnswer !== undefined ? { correctedAnswer: body.data.correctedAnswer } : {}),
        ...(body.data.linkedSections !== undefined ? { linkedSections: body.data.linkedSections } : {}),
      }, req.user?.username || 'sconosciuto');
      if (!updated) {
        res.status(404).json(errorResponse('Domanda non trovata', 'QUESTION_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      void auditLogger.logSuccess({
        action: 'LIBRARIAN_QUESTION_REVIEWED',
        userId: req.user?.userId || 'system',
        username: req.user?.username || 'System',
        resource: 'LIBRARIAN_QUESTION',
        resourceId: id,
        details: { status: body.data.status, corrected: body.data.correctedAnswer !== undefined, linkedSections: body.data.linkedSections?.length },
      });
      res.json(successResponse(updated, 'Valutazione salvata', getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'valutazione domanda');
    }
  }

  /** DELETE /admin/librarian-questions/:id */
  static async remove(req: Request<{ id: string }>, res: Response): Promise<void> {
    const { id } = req.params;
    if (!isValidObjectId(id)) return invalidId(req, res);
    try {
      if (!(await QuestionArchive.remove(id))) {
        res.status(404).json(errorResponse('Domanda non trovata', 'QUESTION_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      void auditLogger.logSuccess({
        action: 'LIBRARIAN_QUESTION_DELETED',
        userId: req.user?.userId || 'system',
        username: req.user?.username || 'System',
        resource: 'LIBRARIAN_QUESTION',
        resourceId: id,
        details: {},
      });
      res.json(successResponse({ _id: id }, 'Domanda eliminata', getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'eliminazione domanda');
    }
  }
}
