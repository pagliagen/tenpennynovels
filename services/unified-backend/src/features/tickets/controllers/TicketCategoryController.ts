import { Request, Response } from 'express';
import { successResponse, errorResponse, createResponse, updateResponse, deleteResponse, getRequestId } from '@shared/utils/apiResponse';
import { logger } from '@shared/utils/logger';
import { TicketCategoryService } from '../services/TicketCategoryService';
import { appConfig } from '@config/runtime';
import { createCategorySchema, updateCategorySchema } from '../utils/categoryRules';
import { withSanitizedDescription } from '../utils/categoryDescription';

const fail = (req: Request, res: Response, status: number, message: string, code: string, details?: unknown) =>
  res.status(status).json(errorResponse(message, code, details as Record<string, unknown> | undefined, status, getRequestId(req)));

const zodDetails = (issues: { path: PropertyKey[]; message: string }[]) =>
  Object.fromEntries(issues.map((i) => [String(i.path[0] ?? 'form'), i.message]));

/** CRUD delle categorie dei ticket (gestionale). Le regole stanno in `utils/categoryRules.ts`. */
export class TicketCategoryController {
  static async list(req: Request, res: Response): Promise<void> {
    try {
      const [categories, usage] = await Promise.all([TicketCategoryService.listAll(), TicketCategoryService.usage()]);
      res.json(successResponse({ categories: categories.map((c) => ({ ...c, ticketCount: usage[c.value] ?? 0 })) }, undefined, getRequestId(req)));
    } catch (error) {
      logger.error('Error listing ticket categories:', error);
      fail(req, res, 500, 'Impossibile leggere le categorie', 'TICKET_CATEGORIES_ERROR');
    }
  }

  static async create(req: Request, res: Response): Promise<void> {
    const desc = withSanitizedDescription(req.body, appConfig.cdn.baseUrl);
    if (!desc.ok) return void fail(req, res, 400, desc.error, 'INVALID_DESCRIPTION');
    const parsed = createCategorySchema.safeParse(desc.body);
    if (!parsed.success) return void fail(req, res, 400, 'Dati categoria non validi', 'VALIDATION_ERROR', zodDetails(parsed.error.issues));
    try {
      const created = await TicketCategoryService.create(parsed.data, req.user?.userId);
      if (created === 'DUPLICATE') return void fail(req, res, 409, 'Esiste già una categoria con questo valore', 'CATEGORY_EXISTS');
      res.status(201).json(createResponse({ category: created }, 'Categoria creata', getRequestId(req)));
    } catch (error) {
      logger.error('Error creating ticket category:', error);
      fail(req, res, 500, 'Impossibile creare la categoria', 'TICKET_CATEGORIES_ERROR');
    }
  }

  static async update(req: Request<{ value: string }>, res: Response): Promise<void> {
    const desc = withSanitizedDescription(req.body, appConfig.cdn.baseUrl);
    if (!desc.ok) return void fail(req, res, 400, desc.error, 'INVALID_DESCRIPTION');
    const parsed = updateCategorySchema.safeParse(desc.body);
    if (!parsed.success) return void fail(req, res, 400, 'Dati categoria non validi', 'VALIDATION_ERROR', zodDetails(parsed.error.issues));
    try {
      const updated = await TicketCategoryService.update(req.params.value, parsed.data, req.user?.userId);
      if (!updated) return void fail(req, res, 404, 'Categoria non trovata', 'CATEGORY_NOT_FOUND');
      res.json(updateResponse({ category: updated }, 'Categoria aggiornata', getRequestId(req)));
    } catch (error) {
      logger.error('Error updating ticket category:', error);
      fail(req, res, 500, 'Impossibile aggiornare la categoria', 'TICKET_CATEGORIES_ERROR');
    }
  }

  static async remove(req: Request<{ value: string }>, res: Response): Promise<void> {
    try {
      const result = await TicketCategoryService.remove(req.params.value);
      if (result === 'NOT_FOUND') return void fail(req, res, 404, 'Categoria non trovata', 'CATEGORY_NOT_FOUND');
      if (result === 'IN_USE') return void fail(req, res, 409, 'Ci sono ticket in questa categoria: disattivala invece di eliminarla', 'CATEGORY_IN_USE');
      res.json(deleteResponse('Categoria eliminata', getRequestId(req)));
    } catch (error) {
      logger.error('Error deleting ticket category:', error);
      fail(req, res, 500, 'Impossibile eliminare la categoria', 'TICKET_CATEGORIES_ERROR');
    }
  }
}
