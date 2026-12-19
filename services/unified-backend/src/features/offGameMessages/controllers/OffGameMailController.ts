import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { OffGameChat } from '../models/OffGameChat';
import { OffGameChatMessage } from '../models/OffGameChatMessage';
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

/**
 * Moderazione della chat OFF-GAME (gestionale).
 * Legge i messaggi VERI delle chat dirette e di gruppo (`OffGameChat` + `OffGameChatMessage`).
 * Fino al 2026-12-19 leggeva la vecchia collection `offgame_messages` (posta OFF-GAME, mai più scritta):
 * la pagina mostrava sempre 0 messaggi mentre i giocatori ne avevano scritti.
 */
export class OffGameMailController {
  /** Aggiunge mittente e titolo della conversazione («Gruppo» o i due nomi) */
  private static async enrich(messages: Array<Record<string, any>>) {
    const chats = await OffGameChat.find({ _id: { $in: messages.map((m) => m.chatId) } })
      .populate('participants', 'name surname')
      .lean();
    const chatById = new Map(chats.map((c) => [c._id.toString(), c]));
    return messages.map((msg) => {
      const chat = chatById.get(msg.chatId?.toString());
      const names = ((chat?.participants ?? []) as unknown as NamedCharacter[]).map(fullName);
      const chatTitle = chat ? (chat.type === 'group' ? `Gruppo «${chat.name || 'senza nome'}»` : names.join(' · ')) : 'Chat non trovata';
      return {
        _id: msg._id.toString(),
        chatId: msg.chatId?.toString(),
        chatTitle,
        chatType: chat?.type,
        participantNames: names,
        senderName: fullName(msg.senderId as NamedCharacter | null),
        content: msg.content,
        messageType: msg.messageType,
        createdAt: msg.sentAt,
        deletedAt: msg.deletedAt,
        isDeleted: !!msg.deletedAt
      };
    });
  }

  /** GET /admin/mail/offgame */
  static async getMessages(req: Request, res: Response): Promise<void> {
    try {
      const { page = 1, limit = 25, search = '', status = 'all', dateFrom, dateTo } = req.query;
      const pageNum = Math.max(1, Number.parseInt(page as string, 10) || 1);
      const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit as string, 10) || 25));

      const filter: Record<string, any> = {};
      if (status === 'active') filter.deletedAt = null;
      else if (status === 'deleted') filter.deletedAt = { $ne: null };
      if (search) filter.content = { $regex: escapeRegex(String(search)), $options: 'i' };
      if (dateFrom || dateTo) {
        filter.sentAt = {};
        if (dateFrom) filter.sentAt.$gte = new Date(dateFrom as string);
        if (dateTo) filter.sentAt.$lte = new Date(`${dateTo as string}T23:59:59.999Z`);
      }

      const [messages, total] = await Promise.all([
        OffGameChatMessage.find(filter)
          .populate('senderId', 'name surname')
          .sort({ sentAt: -1 })
          .skip((pageNum - 1) * limitNum)
          .limit(limitNum)
          .lean(),
        OffGameChatMessage.countDocuments(filter)
      ]);

      res.json(
        successResponse({
          messages: await OffGameMailController.enrich(messages),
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
      logger.error('Error fetching OffGame messages', { error });
      res.status(500).json(errorResponse('Errore nel recupero dei messaggi OffGame', 'FETCH_ERROR'));
    }
  }

  /** GET /admin/mail/offgame/stats */
  static async getStats(_req: Request, res: Response): Promise<void> {
    try {
      const [totalMessages, totalActive, totalDeleted] = await Promise.all([
        OffGameChatMessage.countDocuments(),
        OffGameChatMessage.countDocuments({ deletedAt: null }),
        OffGameChatMessage.countDocuments({ deletedAt: { $ne: null } })
      ]);
      res.json(successResponse({ totalMessages, totalActive, totalDeleted }));
    } catch (error) {
      logger.error('Error fetching OffGame stats', { error });
      res.status(500).json(errorResponse('Errore nel recupero delle statistiche', 'STATS_ERROR'));
    }
  }

  /** GET /admin/mail/offgame/:id */
  static async getMessage(req: Request, res: Response): Promise<void> {
    try {
      const message = await OffGameChatMessage.findById(req.params.id).populate('senderId', 'name surname').lean();
      if (!message) {
        res.status(404).json(errorResponse('Messaggio non trovato', 'NOT_FOUND'));
        return;
      }
      const [enriched] = await OffGameMailController.enrich([message]);
      res.json(successResponse(enriched));
    } catch (error) {
      logger.error('Error fetching OffGame message', { error, messageId: req.params.id });
      res.status(500).json(errorResponse('Errore nel recupero del messaggio', 'FETCH_ERROR'));
    }
  }

  /** Dopo una rimozione, `lastMessage` della chat deve puntare all'ultimo messaggio ancora visibile */
  private static async refreshLastMessage(chatIds: unknown[]): Promise<void> {
    for (const chatId of new Set(chatIds.map(String))) {
      const last = await OffGameChatMessage.findOne({ chatId, deletedAt: null }).sort({ sentAt: -1 }).select('_id').lean();
      await OffGameChat.updateOne({ _id: chatId }, last ? { lastMessage: last._id } : { $unset: { lastMessage: '' } });
    }
  }

  /** DELETE /admin/mail/offgame/:id/hard (motivo obbligatorio) */
  static async hardDelete(req: Request, res: Response): Promise<void> {
    try {
      const reason = String(req.body?.reason ?? '').trim();
      if (!reason) {
        res.status(400).json(errorResponse('Motivazione richiesta per eliminazione permanente', 'REASON_REQUIRED'));
        return;
      }
      const message = await OffGameChatMessage.findByIdAndDelete(req.params.id);
      if (!message) {
        res.status(404).json(errorResponse('Messaggio non trovato', 'NOT_FOUND'));
        return;
      }
      await OffGameMailController.refreshLastMessage([message.chatId]);
      logger.warn('OffGame message hard deleted', {
        messageId: req.params.id,
        reason,
        adminUserId: req.user?.userId,
        content: message.content.substring(0, 100)
      });
      res.json(successResponse(undefined, 'Messaggio eliminato permanentemente'));
    } catch (error) {
      logger.error('Error hard deleting OffGame message', { error, messageId: req.params.id });
      res.status(500).json(errorResponse('Errore durante l\'eliminazione', 'DELETE_ERROR'));
    }
  }

  /** POST /admin/mail/offgame/:id/soft-delete */
  static async softDelete(req: Request, res: Response): Promise<void> {
    try {
      const message = await OffGameChatMessage.findByIdAndUpdate(req.params.id, { deletedAt: new Date() }, { new: true });
      if (!message) {
        res.status(404).json(errorResponse('Messaggio non trovato', 'NOT_FOUND'));
        return;
      }
      await OffGameMailController.refreshLastMessage([message.chatId]);
      logger.info('OffGame message soft deleted', {
        messageId: req.params.id,
        adminUserId: req.user?.userId,
        content: message.content.substring(0, 100)
      });
      res.json(successResponse(message, 'Messaggio archiviato'));
    } catch (error) {
      logger.error('Error soft deleting OffGame message', { error, messageId: req.params.id });
      res.status(500).json(errorResponse('Errore durante l\'archiviazione', 'DELETE_ERROR'));
    }
  }

  /** POST /admin/mail/offgame/bulk-delete */
  static async bulkDelete(req: Request, res: Response): Promise<void> {
    try {
      const { messageIds, deleteType, reason } = req.body;
      if (!Array.isArray(messageIds) || messageIds.length === 0) {
        res.status(400).json(errorResponse('IDs messaggi non validi', 'INVALID_IDS'));
        return;
      }
      if (deleteType === 'hard' && !String(reason ?? '').trim()) {
        res.status(400).json(errorResponse('Motivazione richiesta per eliminazione permanente multipla', 'REASON_REQUIRED'));
        return;
      }
      const chatIds = await OffGameChatMessage.find({ _id: { $in: messageIds } }).distinct('chatId');
      let count: number;
      if (deleteType === 'hard') {
        count = (await OffGameChatMessage.deleteMany({ _id: { $in: messageIds } })).deletedCount;
      } else {
        count = (await OffGameChatMessage.updateMany({ _id: { $in: messageIds } }, { deletedAt: new Date() })).modifiedCount;
      }
      await OffGameMailController.refreshLastMessage(chatIds);
      logger.warn('OffGame messages bulk deleted', {
        count,
        deleteType,
        reason,
        adminUserId: req.user?.userId,
        severity: count > 50 ? 'critical' : 'high'
      });
      res.json(successResponse({ deletedCount: count }, `${count} messaggi ${deleteType === 'hard' ? 'eliminati' : 'archiviati'}`));
    } catch (error) {
      logger.error('Error bulk deleting OffGame messages', { error });
      res.status(500).json(errorResponse('Errore durante l\'eliminazione multipla', 'BULK_DELETE_ERROR'));
    }
  }
}
