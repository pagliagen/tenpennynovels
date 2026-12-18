import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { OnGameMailService, OnGameMailError } from '@core/chat/services/OnGameMailService';
import { isOnGameCategory } from '@core/chat/constants/onGameCategories';
import { logger } from '@shared/utils/logger';
import { successResponse, errorResponse } from '@shared/utils/apiResponse';

/**
 * Posta ON (in-character): HTTP sottile sopra `OnGameMailService`.
 *
 * - POST   /game/messages                      nuovo messaggio (posta/telefonata → 1 destinatario; evento → più destinatari + titolo)
 * - POST   /game/ongame-threads/:id/messages   risposta in una conversazione (obbligatoria per gli eventi)
 * - GET    /game/ongame-threads                elenco conversazioni
 * - GET    /game/ongame-threads/:id            conversazione con messaggi (azzera i non letti)
 * - DELETE /game/messages/:id                  elimina un proprio messaggio (5 minuti)
 */
const asId = (value: unknown): mongoose.Types.ObjectId | null =>
  typeof value === 'string' && mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(value) : null;

function fail(res: Response, error: unknown, what: string): void {
  if (error instanceof OnGameMailError) {
    res.status(error.status).json(errorResponse(error.message, error.code));
    return;
  }
  logger.error(`Errore Posta ON (${what})`, { error });
  res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_ERROR'));
}

export class OnGameMessageController {
  static async sendMessage(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      if (!me) {
        res.status(400).json(errorResponse('Selezione del personaggio richiesta', 'CHARACTER_REQUIRED'));
        return;
      }
      const { category, recipientIds, subject, title, content } = req.body ?? {};
      if (!isOnGameCategory(category)) {
        res.status(400).json(errorResponse('Tipologia di messaggio non valida', 'INVALID_CATEGORY'));
        return;
      }
      if (typeof content !== 'string') {
        res.status(400).json(errorResponse('Il messaggio è obbligatorio', 'MISSING_REQUIRED_FIELDS'));
        return;
      }
      const recipients = Array.isArray(recipientIds) ? recipientIds.map(asId) : [];
      if (recipients.length === 0 || recipients.some((r) => r === null)) {
        res.status(400).json(errorResponse('Destinatari non validi', 'RECIPIENTS_REQUIRED'));
        return;
      }
      const ids = recipients as mongoose.Types.ObjectId[];

      if (category === 'evento') {
        const { thread, message } = await OnGameMailService.createEvent({
          senderId: me,
          participantIds: ids,
          title: typeof title === 'string' ? title : '',
          content
        });
        res.status(201).json(successResponse({ threadId: thread._id.toString(), message }, 'Evento creato'));
        return;
      }

      if (ids.length !== 1) {
        res.status(400).json(errorResponse('Questa tipologia ha un solo destinatario', 'TOO_MANY_RECIPIENTS'));
        return;
      }
      const message = await OnGameMailService.sendToCharacter({
        category,
        senderId: me,
        recipientId: ids[0]!,
        ...(typeof subject === 'string' ? { subject } : {}),
        content
      });
      res.status(201).json(successResponse({ threadId: message.onGameThreadId.toString(), message }, 'Messaggio inviato'));
    } catch (error) {
      fail(res, error, 'sendMessage');
    }
  }

  static async reply(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      const threadId = asId(req.params.id);
      if (!me || !threadId) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_REQUEST'));
        return;
      }
      const { subject, content } = req.body ?? {};
      if (typeof content !== 'string') {
        res.status(400).json(errorResponse('Il messaggio è obbligatorio', 'MISSING_REQUIRED_FIELDS'));
        return;
      }
      const message = await OnGameMailService.reply({
        threadId,
        senderId: me,
        ...(typeof subject === 'string' ? { subject } : {}),
        content
      });
      res.status(201).json(successResponse({ threadId: threadId.toString(), message }, 'Messaggio inviato'));
    } catch (error) {
      fail(res, error, 'reply');
    }
  }

  static async getThreads(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      if (!me) {
        res.status(400).json(errorResponse('Selezione del personaggio richiesta', 'CHARACTER_REQUIRED'));
        return;
      }
      const page = Math.max(1, Number.parseInt(req.query.page as string) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit as string) || 25));
      res.status(200).json(successResponse(await OnGameMailService.listThreads(me, page, limit)));
    } catch (error) {
      fail(res, error, 'getThreads');
    }
  }

  static async getThread(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      const threadId = asId(req.params.id);
      if (!me || !threadId) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_REQUEST'));
        return;
      }
      res.status(200).json(successResponse(await OnGameMailService.getThread(threadId, me)));
    } catch (error) {
      fail(res, error, 'getThread');
    }
  }

  static async search(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      if (!me) {
        res.status(400).json(errorResponse('Selezione del personaggio richiesta', 'CHARACTER_REQUIRED'));
        return;
      }
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      res.status(200).json(successResponse({ threadIds: await OnGameMailService.searchThreadIds(me, q) }));
    } catch (error) {
      fail(res, error, 'search');
    }
  }

  static async markAllRead(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      if (!me) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_REQUEST'));
        return;
      }
      await OnGameMailService.markAllRead(me);
      res.status(200).json(successResponse(undefined, 'Messaggi letti'));
    } catch (error) {
      fail(res, error, 'markAllRead');
    }
  }

  static async markRead(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      const threadId = asId(req.params.id);
      if (!me || !threadId) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_REQUEST'));
        return;
      }
      await OnGameMailService.markRead(threadId, me);
      res.status(200).json(successResponse(undefined, 'Conversazione letta'));
    } catch (error) {
      fail(res, error, 'markRead');
    }
  }

  static async leaveEvent(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      const threadId = asId(req.params.id);
      if (!me || !threadId) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_REQUEST'));
        return;
      }
      await OnGameMailService.leaveEvent(threadId, me);
      res.status(200).json(successResponse(undefined, 'Sei uscito dall\'evento'));
    } catch (error) {
      fail(res, error, 'leaveEvent');
    }
  }

  static async deleteMessage(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      const messageId = asId(req.params.id);
      if (!me || !messageId) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_REQUEST'));
        return;
      }
      const isMaster = !!(req.character?.gameplayRoles?.includes('master') || req.character?.isGestore);
      await OnGameMailService.deleteMessage(messageId, me, isMaster);
      res.status(200).json(successResponse(undefined, 'Messaggio eliminato'));
    } catch (error) {
      fail(res, error, 'deleteMessage');
    }
  }
}
