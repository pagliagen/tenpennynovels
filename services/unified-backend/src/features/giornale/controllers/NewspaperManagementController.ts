import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { isValidObjectId } from '@shared/utils/validation';
import {
  createResponse, deleteResponse, errorResponse, getRequestId, listResponse, updateResponse,
} from '@shared/utils/apiResponse';
import { auditLogger } from '@modules/admin/utils/auditLogger';
import { logger } from '@shared/utils/logger';
import { NewspaperItem } from '../models/NewspaperItem';
import { statusFilter, statusOf } from '../utils/newspaperWindow';
import { createNewspaperBody, listNewspaperQuery, updateNewspaperBody } from '../utils/validation';

interface Row { _id: unknown; text: string; startsAt: Date; endsAt?: Date | null; createdBy?: string; lastModifiedBy?: string; createdAt?: Date; updatedAt?: Date }

const toDto = (r: Row, now: Date) => ({
  _id: String(r._id),
  text: r.text,
  startsAt: r.startsAt,
  endsAt: r.endsAt ?? null,
  status: statusOf(r, now),
  createdBy: r.createdBy ?? null,
  lastModifiedBy: r.lastModifiedBy ?? null,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const actor = (req: Request) => ({
  userId: req.user?.userId || 'system',
  username: req.user?.username || 'System',
});

const invalid = (req: Request, res: Response, issues: { path: PropertyKey[]; message: string }[]): void => {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[String(i.path[0] ?? 'body')] = i.message;
  res.status(400).json(errorResponse(issues[0]?.message ?? 'Dati non validi', 'VALIDATION_ERROR', fields, 400, getRequestId(req)));
};

const fail = (req: Request, res: Response, error: unknown, what: string): void => {
  logger.error(`[Giornale] ${what} fallito`, { error });
  res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
};

export class NewspaperManagementController {
  /** GET /admin/newspaper?page&limit&status */
  static async list(req: Request, res: Response): Promise<void> {
    try {
      const q = listNewspaperQuery.parse(req.query);
      const now = new Date();
      const filter = q.status ? statusFilter(q.status, now) : {};
      const [rows, total] = await Promise.all([
        NewspaperItem.find(filter).sort({ startsAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
        NewspaperItem.countDocuments(filter),
      ]);
      const totalPages = Math.max(1, Math.ceil(total / q.limit));
      res.json(listResponse(rows.map((r) => toDto(r as Row, now)), {
        currentPage: q.page, pageSize: q.limit, totalItems: total, totalPages,
        hasNextPage: q.page < totalPages, hasPreviousPage: q.page > 1,
      }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'elenco notizie');
    }
  }

  /** POST /admin/newspaper */
  static async create(req: Request, res: Response): Promise<void> {
    const body = createNewspaperBody.safeParse(req.body);
    if (!body.success) return invalid(req, res, body.error.issues);
    try {
      const { username, userId } = actor(req);
      const doc = await NewspaperItem.create({ ...body.data, createdBy: username, lastModifiedBy: username });
      void auditLogger.logSuccess({
        action: 'NEWSPAPER_ITEM_CREATED', userId, username, resource: 'NEWSPAPER_ITEM',
        resourceId: String(doc._id), details: { startsAt: body.data.startsAt, endsAt: body.data.endsAt },
      });
      res.status(201).json(createResponse(toDto(doc.toObject() as Row, new Date()), 'Notizia creata', getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'creazione notizia');
    }
  }

  /** PATCH /admin/newspaper/:id — campi non inviati = non toccati; `endsAt: null` toglie la scadenza. */
  static async update(req: Request<{ id: string }>, res: Response): Promise<void> {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json(errorResponse('ID notizia non valido', 'INVALID_NEWSPAPER_ID', undefined, 400, getRequestId(req)));
      return;
    }
    const body = updateNewspaperBody.safeParse(req.body);
    if (!body.success) return invalid(req, res, body.error.issues);
    try {
      const current = await NewspaperItem.findById(new Types.ObjectId(id)).lean();
      if (!current) {
        res.status(404).json(errorResponse('Notizia non trovata', 'NEWSPAPER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      // Il controllo «fine dopo inizio» del body vede solo ciò che è stato inviato: si rifà sul risultato.
      const startsAt = body.data.startsAt ?? current.startsAt;
      const endsAt = body.data.endsAt === undefined ? current.endsAt ?? null : body.data.endsAt;
      if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
        return invalid(req, res, [{ path: ['endsAt'], message: 'La fine deve essere dopo l\'inizio' }]);
      }
      const { username, userId } = actor(req);
      // Solo i campi noti e già tipizzati da zod, uno per uno: mai lo spread dell'input dentro l'operatore.
      const set: { text?: string; startsAt?: Date; endsAt?: Date | null; lastModifiedBy: string } = { lastModifiedBy: username };
      if (body.data.text !== undefined) set.text = body.data.text;
      if (body.data.startsAt !== undefined) set.startsAt = body.data.startsAt;
      if (body.data.endsAt !== undefined) set.endsAt = body.data.endsAt;
      const updated = await NewspaperItem.findByIdAndUpdate(
        new Types.ObjectId(id),
        { $set: set },
        { new: true, runValidators: true },
      ).lean();
      void auditLogger.logSuccess({
        action: 'NEWSPAPER_ITEM_UPDATED', userId, username, resource: 'NEWSPAPER_ITEM', resourceId: id,
        details: { fields: Object.keys(body.data) },
      });
      res.json(updateResponse(toDto(updated as Row, new Date()), 'Notizia aggiornata', getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'modifica notizia');
    }
  }

  /** DELETE /admin/newspaper/:id — eliminazione fisica (con audit): il contenuto non è referenziato da nulla. */
  static async remove(req: Request<{ id: string }>, res: Response): Promise<void> {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json(errorResponse('ID notizia non valido', 'INVALID_NEWSPAPER_ID', undefined, 400, getRequestId(req)));
      return;
    }
    try {
      const removed = await NewspaperItem.findByIdAndDelete(new Types.ObjectId(id)).lean();
      if (!removed) {
        res.status(404).json(errorResponse('Notizia non trovata', 'NEWSPAPER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      const { username, userId } = actor(req);
      void auditLogger.logSuccess({
        action: 'NEWSPAPER_ITEM_DELETED', userId, username, resource: 'NEWSPAPER_ITEM', resourceId: id,
        details: { text: removed.text.slice(0, 120) },
      });
      res.json(deleteResponse('Notizia eliminata', getRequestId(req)));
    } catch (error: unknown) {
      fail(req, res, error, 'eliminazione notizia');
    }
  }
}
