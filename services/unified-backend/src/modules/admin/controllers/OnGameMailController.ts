import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { OnGameMessage } from '@core/chat/models/OnGameMessage';
import { OnGameThread } from '@core/chat/models/OnGameThread';
import { isOnGameCategory } from '@core/chat/constants/onGameCategories';
import { successResponse, errorResponse } from '@shared/utils/apiResponse';
import { logger } from '@shared/utils/logger';

interface NamedCharacter {
  _id: mongoose.Types.ObjectId;
  name: string;
  surname?: string;
}
const fullName = (c: NamedCharacter | null | undefined): string =>
  c ? `${c.name} ${c.surname || ''}`.trim() : 'Sconosciuto';

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Moderazione della Posta ON (gestionale). I destinatari sono i partecipanti del thread meno il mittente. */
export class OnGameMailController {
  /** Arricchisce i messaggi con mittente, destinatari e titolo della conversazione */
  private static async enrich(messages: Array<Record<string, any>>) {
    const threads = await OnGameThread.find({ _id: { $in: messages.map((m) => m.onGameThreadId) } })
      .populate('participants', 'name surname')
      .lean();
    const byId = new Map(threads.map((t) => [t._id.toString(), t]));
    return messages.map((msg) => {
      const thread = byId.get(msg.onGameThreadId.toString());
      const sender = msg.senderId as NamedCharacter | null;
      const others = ((thread?.participants ?? []) as unknown as NamedCharacter[]).filter(
        (p) => p._id.toString() !== sender?._id?.toString()
      );
      return {
        ...msg,
        _id: msg._id.toString(),
        senderName: fullName(sender),
        recipientNames: others.map(fullName),
        recipientName: others.map(fullName).join(', ') || 'Sconosciuto',
        threadTitle: thread?.title,
        isDeleted: !!msg.deletedAt
      };
    });
  }

  /** GET /admin/mail/ongame — filtri: search, category, status (all|active|deleted), dateFrom, dateTo, characterId */
  static async getMessages(req: Request, res: Response): Promise<void> {
    try {
      const { page = 1, limit = 25, search = '', category = 'all', status = 'all', dateFrom, dateTo, characterId } = req.query;
      const pageNum = Math.max(1, Number.parseInt(page as string, 10) || 1);
      const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit as string, 10) || 25));

      const filter: Record<string, unknown> = {};
      if (status === 'active') filter.deletedAt = { $exists: false };
      else if (status === 'deleted') filter.deletedAt = { $exists: true };
      if (isOnGameCategory(category)) filter.category = category;
      if (search) {
        const rx = { $regex: escapeRegex(String(search)), $options: 'i' };
        filter.$or = [{ subject: rx }, { content: rx }];
      }
      if (dateFrom || dateTo) {
        const range: Record<string, Date> = {};
        if (dateFrom) range.$gte = new Date(dateFrom as string);
        if (dateTo) range.$lte = new Date(dateTo as string);
        filter.sentAt = range;
      }
      if (typeof characterId === 'string' && mongoose.isValidObjectId(characterId)) {
        // Messaggi scritti o ricevuti da quel personaggio
        const threadIds = await OnGameThread.find({ participants: characterId }).distinct('_id');
        filter.onGameThreadId = { $in: threadIds };
      }

      const [messages, total] = await Promise.all([
        OnGameMessage.find(filter)
          .populate('senderId', 'name surname')
          .sort({ sentAt: -1 })
          .skip((pageNum - 1) * limitNum)
          .limit(limitNum)
          .lean(),
        OnGameMessage.countDocuments(filter)
      ]);

      res.json(
        successResponse({
          messages: await OnGameMailController.enrich(messages),
          pagination: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
            hasNextPage: pageNum * limitNum < total,
            hasPrevPage: pageNum > 1
          }
        })
      );
    } catch (error) {
      logger.error('Error fetching OnGame messages', { error });
      res.status(500).json(errorResponse('Errore nel recupero dei messaggi OnGame', 'FETCH_ERROR'));
    }
  }

  /** GET /admin/mail/ongame/stats */
  static async getStats(_req: Request, res: Response): Promise<void> {
    try {
      const [totalMessages, totalDeleted, messagesByCategory, messagesByDay] = await Promise.all([
        OnGameMessage.countDocuments(),
        OnGameMessage.countDocuments({ deletedAt: { $exists: true } }),
        OnGameMessage.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
        OnGameMessage.aggregate([
          { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$sentAt' } }, count: { $sum: 1 } } },
          { $sort: { _id: -1 } },
          { $limit: 30 }
        ])
      ]);
      res.json(
        successResponse({
          totalMessages,
          totalActive: totalMessages - totalDeleted,
          totalDeleted,
          messagesByCategory,
          messagesByDay
        })
      );
    } catch (error) {
      logger.error('Error fetching OnGame stats', { error });
      res.status(500).json(errorResponse('Errore nel recupero delle statistiche', 'STATS_ERROR'));
    }
  }

  /** GET /admin/mail/ongame/:id */
  static async getMessage(req: Request, res: Response): Promise<void> {
    try {
      const message = await OnGameMessage.findById(req.params.id).populate('senderId', 'name surname').lean();
      if (!message) {
        res.status(404).json(errorResponse('Messaggio non trovato', 'NOT_FOUND'));
        return;
      }
      const [enriched] = await OnGameMailController.enrich([message]);
      res.json(successResponse(enriched));
    } catch (error) {
      logger.error('Error fetching OnGame message', { error, messageId: req.params.id });
      res.status(500).json(errorResponse('Errore nel recupero del messaggio', 'FETCH_ERROR'));
    }
  }

  /** Dopo un'eliminazione l'anteprima del thread torna all'ultimo messaggio visibile */
  private static async refreshThreadPreview(threadId: mongoose.Types.ObjectId): Promise<void> {
    const last = await OnGameMessage.findOne({ onGameThreadId: threadId, deletedAt: { $exists: false } })
      .sort({ sentAt: -1 })
      .lean();
    await OnGameThread.updateOne(
      { _id: threadId },
      { $set: { lastMessagePreview: last ? last.content.replace(/\s+/g, ' ').slice(0, 500) : '' } }
    );
  }

  /** DELETE /admin/mail/ongame/:id/hard — definitiva, con motivazione */
  static async hardDelete(req: Request, res: Response): Promise<void> {
    try {
      const { reason } = req.body ?? {};
      if (!reason) {
        res.status(400).json(errorResponse('Motivazione richiesta per eliminazione permanente', 'REASON_REQUIRED'));
        return;
      }
      const message = await OnGameMessage.findByIdAndDelete(req.params.id);
      if (!message) {
        res.status(404).json(errorResponse('Messaggio non trovato', 'NOT_FOUND'));
        return;
      }
      await OnGameMailController.refreshThreadPreview(message.onGameThreadId);
      logger.warn('OnGame message hard deleted', { messageId: req.params.id, reason, adminUserId: req.user?.userId });
      res.json(successResponse(undefined, 'Messaggio eliminato permanentemente'));
    } catch (error) {
      logger.error('Error hard deleting OnGame message', { error, messageId: req.params.id });
      res.status(500).json(errorResponse("Errore durante l'eliminazione", 'DELETE_ERROR'));
    }
  }

  /** POST /admin/mail/ongame/:id/soft-delete — nasconde a tutti */
  static async softDelete(req: Request, res: Response): Promise<void> {
    try {
      const message = await OnGameMessage.findByIdAndUpdate(req.params.id, { deletedAt: new Date() }, { new: true });
      if (!message) {
        res.status(404).json(errorResponse('Messaggio non trovato', 'NOT_FOUND'));
        return;
      }
      await OnGameMailController.refreshThreadPreview(message.onGameThreadId);
      logger.info('OnGame message soft deleted', { messageId: req.params.id, adminUserId: req.user?.userId });
      res.json(successResponse(message, 'Messaggio archiviato'));
    } catch (error) {
      logger.error('Error soft deleting OnGame message', { error, messageId: req.params.id });
      res.status(500).json(errorResponse("Errore durante l'archiviazione", 'DELETE_ERROR'));
    }
  }

  /** POST /admin/mail/ongame/bulk-delete */
  static async bulkDelete(req: Request, res: Response): Promise<void> {
    try {
      const { messageIds, deleteType, reason } = req.body ?? {};
      if (!Array.isArray(messageIds) || messageIds.length === 0 || !messageIds.every((i) => mongoose.isValidObjectId(i))) {
        res.status(400).json(errorResponse('IDs messaggi non validi', 'INVALID_IDS'));
        return;
      }
      if (deleteType === 'hard' && !reason) {
        res.status(400).json(errorResponse('Motivazione richiesta per eliminazione permanente multipla', 'REASON_REQUIRED'));
        return;
      }
      const threadIds = await OnGameMessage.find({ _id: { $in: messageIds } }).distinct('onGameThreadId');
      let count: number;
      if (deleteType === 'hard') {
        count = (await OnGameMessage.deleteMany({ _id: { $in: messageIds } })).deletedCount;
      } else {
        count = (await OnGameMessage.updateMany({ _id: { $in: messageIds } }, { deletedAt: new Date() })).modifiedCount;
      }
      await Promise.all(threadIds.map((t) => OnGameMailController.refreshThreadPreview(t)));
      logger.warn('OnGame messages bulk deleted', { count, deleteType, reason, adminUserId: req.user?.userId });
      res.json(successResponse({ deletedCount: count }, `${count} messaggi ${deleteType === 'hard' ? 'eliminati' : 'archiviati'}`));
    } catch (error) {
      logger.error('Error bulk deleting OnGame messages', { error });
      res.status(500).json(errorResponse("Errore durante l'eliminazione multipla", 'BULK_DELETE_ERROR'));
    }
  }
}
