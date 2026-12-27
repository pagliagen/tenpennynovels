import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ChatModerationAction } from '@database/models/ChatModerationAction';
import { OnGameMessage } from '@core/chat/models/OnGameMessage';
import { OnGameThread } from '@core/chat/models/OnGameThread';
// boundary-allow: ChatModerationController è infrastruttura di moderazione condivisa
// fra location/onGame/offGame, resta fuori dal perimetro della feature offGameMessages.
import { OffGameChatMessage } from '@features/offGameMessages/api';
import { Character } from '@core/character/models/Character';
import { User } from '@core/auth/models/User';
import { logger } from '../utils/logger';
import { redis } from '@config/runtime/redis';
import type { SuccessResponse, ErrorResponse, ListResponse } from '@shared/types/responses';
import { successResponse, errorResponse, listResponse, createResponse, updateResponse, getRequestId } from '@shared/utils/apiResponse';

import { escapeRegex, isValidObjectId } from '@shared/utils/validation';
import { PaginationInfo } from '../types/management';

export class ChatModerationController {

  /**
   * Take moderation action on a message
   * POST /admin/chat/moderation-action
   */
  static async takeModerationAction(req: Request, res: Response): Promise<void> {
    const moderatorId = req.user!.userId;
    const moderatorUsername = req.user!.username;
    
    try {
      const {
        messageId,
        messageType,
        action,
        reason,
        severity,
        duration,
        modifiedContent
      } = req.body;
      
      // Validate action type
      const validActions = ['hide', 'delete', 'warn_sender', 'ban_sender', 'edit_content', 'flag_inappropriate', 'restore'];
      if (!validActions.includes(action)) {
        res.status(400).json(errorResponse(
          'Azione di moderazione non valida',
          'INVALID_ACTION',
          undefined,
          400,
          getRequestId(req)
        ));
        return;
      }
      
      // messageId arriva dal body: solo una stringa ObjectId, mai un oggetto (un `{ $ne: ... }` finirebbe nel filtro come operatore).
      if (typeof messageId !== 'string' || !isValidObjectId(messageId)) {
        res.status(400).json(errorResponse(
          'ID messaggio non valido',
          'INVALID_MESSAGE_ID',
          undefined,
          400,
          getRequestId(req)
        ));
        return;
      }
      const messageObjectId = new Types.ObjectId(messageId);

      // Fetch original message
      let originalMessage: any = null;
      let messageCollection = '';
      
      switch (messageType) {
        case 'ongame':
          originalMessage = await OnGameMessage.findById(messageObjectId)
            .populate('senderId', 'name userId');
          messageCollection = 'ongame_messages';
          break;
        
        case 'offgame':
          originalMessage = await OffGameChatMessage.findById(messageObjectId)
            .populate('senderId', 'name userId')
            .populate('chatId');
          messageCollection = 'offgame_chat_messages';
          break;
        
        default:
          res.status(400).json(errorResponse(
            'Tipo di messaggio non supportato per la moderazione',
            'UNSUPPORTED_MESSAGE_TYPE',
            undefined,
            400,
            getRequestId(req)
          ));
          return;
      }
      
      if (!originalMessage) {
        res.status(404).json(errorResponse(
          'Messaggio non trovato',
          'MESSAGE_NOT_FOUND',
          undefined,
          404,
          getRequestId(req)
        ));
        return;
      }
      
      // Get sender information
      const senderId = originalMessage.senderId;
      const senderName = senderId?.name || 'Unknown';
      const senderUserId = senderId?.userId;
      
      // Posta ON: i destinatari sono gli altri partecipanti della conversazione
      let onGameRecipients: unknown[] | undefined;
      if (messageType === 'ongame') {
        const thread = await OnGameThread.findById(originalMessage.onGameThreadId).lean();
        onGameRecipients = (thread?.participants ?? []).filter((p) => p.toString() !== senderId?._id?.toString());
      }

      // Create original message snapshot
      const originalMessageSnapshot = {
        content: originalMessage.content,
        sender: {
          characterId: senderId?._id,
          characterName: senderName,
          userId: senderUserId
        },
        timestamp: originalMessage.sentAt || originalMessage.createdAt,
        ...(messageType === 'ongame' && { recipients: onGameRecipients }),
        ...(messageType === 'offgame' && { chatId: originalMessage.chatId })
      };
      
      // Create moderation action
      const moderationAction = new ChatModerationAction({
        messageId,
        messageType,
        messageCollection,
        originalMessage: originalMessageSnapshot,
        action,
        reason,
        severity: severity || 'medium',
        modifiedContent,
        moderatorId,
        moderatorUsername,
        moderatorUserRoles: req.user!.userRoles || [],
        moderatorCharacterRoles: req.user!.characterRoles || [],
        targetCharacterId: senderId?._id,
        targetCharacterName: senderName,
        targetUserId: senderUserId,
        duration: duration ? Number.parseInt(duration) : undefined,
        isAutomaticAction: false,
        escalationLevel: 'none'
      });
      
      await moderationAction.save();
      
      // Apply the moderation action
      await this.applyModerationAction(originalMessage, action, modifiedContent);
      
      // Notify relevant parties
      await this.notifyModerationAction({
        action,
        targetCharacterName: senderName,
        moderatorUsername,
        reason: reason.substring(0, 100),
        messageType
      });
      
      logger.info('Moderation action taken', {
        actionId: moderationAction._id,
        messageId,
        messageType,
        action,
        targetCharacter: senderName,
        moderatorId
      });
      
      res.json(updateResponse(
        {
          actionId: moderationAction._id,
          action,
          targetCharacter: senderName
        },
        'Azione di moderazione eseguita con successo',
        getRequestId(req)
      ));
      
    } catch (error: any) {
      logger.error('Failed to take moderation action', {
        moderatorId,
        messageId: req.body.messageId,
        action: req.body.action,
        error: error instanceof Error ? error.message : String(error)
      });
      
      res.status(500).json(errorResponse(
        'Impossibile eseguire l\'azione di moderazione',
        'MODERATION_ACTION_ERROR',
        undefined,
        500,
        getRequestId(req)
      ));
    }
  }

  /**
   * Get all moderation actions with filtering
   * GET /admin/chat/moderation-actions
   */
  static async getModerationActions(req: Request, res: Response): Promise<void> {
    try {
      const {
        limit = 50,
        skip = 0,
        sortBy = 'actionTakenAt',
        sortOrder = 'desc'
      } = req.query;

      // CWE-943: `as string` è solo un cast a compile-time — a runtime i valori
      // possono essere oggetti (?action[$where]=..., qs li trasforma), e
      // finirebbero diretti nel filtro Mongo. Guardia typeof reale.
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;
      const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
      const moderatorId = typeof req.query.moderatorId === 'string' ? req.query.moderatorId : undefined;
      const targetCharacterId = typeof req.query.targetCharacterId === 'string' ? req.query.targetCharacterId : undefined;
      const isActive = typeof req.query.isActive === 'string' ? req.query.isActive : undefined;

      let filter: any = {};

      if (action) filter.action = action;
      if (severity) filter.severity = severity;
      if (moderatorId) filter.moderatorId = moderatorId;
      if (targetCharacterId) filter.targetCharacterId = targetCharacterId;
      if (isActive !== undefined) {
        filter.isActive = isActive === 'true';
        if (filter.isActive) {
          filter.$or = [
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: new Date() } }
          ];
        }
      }
      
      const sortOption: any = {};
      sortOption[sortBy as string] = sortOrder === 'asc' ? 1 : -1;
      
      const actions = await ChatModerationAction.find(filter)
        .populate('moderatorId', 'name')
        .populate('targetCharacterId', 'name')
        .sort(sortOption)
        .limit(Number.parseInt(limit as string))
        .skip(Number.parseInt(skip as string));
      
      const totalCount = await ChatModerationAction.countDocuments(filter);
      
      const skipNum = Number.parseInt(skip as string);
      const limitNum = Number.parseInt(limit as string);
      const pageNum = Math.floor(skipNum / limitNum) + 1;
      const totalPages = Math.ceil(totalCount / limitNum);

      const pagination: PaginationInfo = {
        currentPage: pageNum,
        totalPages,
        totalItems: totalCount,
        pageSize: limitNum,
        hasNextPage: pageNum < totalPages,
        hasPreviousPage: pageNum > 1
      };

      res.json(successResponse(
        {
          actions,
          pagination
        },
        undefined,
        getRequestId(req)
      ));
      
    } catch (error: any) {
      logger.error('Failed to get moderation actions', {
        error: error instanceof Error ? error.message : String(error)
      });
      
      res.status(500).json(errorResponse(
        'Impossibile recuperare le azioni di moderazione',
        'GET_ACTIONS_ERROR',
        undefined,
        500,
        getRequestId(req)
      ));
    }
  }

  /**
   * Search messages across all chat systems
   * GET /admin/chat/search-messages
   */
  static async searchMessages(req: Request, res: Response): Promise<void> {
    try {
      const { 
        query,
        messageType,
        senderId,
        startDate,
        endDate,
        limit = 100
      } = req.query;
      
      if (!query || typeof query !== 'string' || query.length < 3) {
        res.status(400).json(errorResponse(
          'La query di ricerca deve contenere almeno 3 caratteri',
          'INVALID_SEARCH_QUERY',
          undefined,
          400,
          getRequestId(req)
        ));
        return;
      }
      
      const results: any[] = [];
      const escapedQuery = escapeRegex(query);

      // senderId e le date arrivano dalla query string: un valore non scalare (`?senderId[$ne]=x`) finirebbe nel filtro come operatore.
      if (senderId !== undefined && (typeof senderId !== 'string' || !isValidObjectId(senderId))) {
        res.status(400).json(errorResponse('ID mittente non valido', 'INVALID_SENDER_ID', undefined, 400, getRequestId(req)));
        return;
      }
      const parseDate = (value: unknown): Date | null | undefined => {
        if (value === undefined) return undefined;
        if (typeof value !== 'string') return null;
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? null : d;
      };
      const fromDate = parseDate(startDate);
      const toDate = parseDate(endDate);
      if (fromDate === null || toDate === null) {
        res.status(400).json(errorResponse('Data non valida', 'INVALID_DATE', undefined, 400, getRequestId(req)));
        return;
      }
      const senderObjectId = typeof senderId === 'string' ? new Types.ObjectId(senderId) : undefined;
      const maxResults = Math.min(Number.parseInt(String(limit), 10) || 100, 50);
      
      // Search OnGame messages
      if (!messageType || messageType === 'ongame') {
        let filter: any = {
          $or: [
            { subject: { $regex: escapedQuery, $options: 'i' } },
            { content: { $regex: escapedQuery, $options: 'i' } }
          ]
        };

        if (senderObjectId) filter.senderId = senderObjectId;
        if (fromDate) filter.sentAt = { $gte: fromDate };
        if (toDate) filter.sentAt = { ...filter.sentAt, $lte: toDate };

        const ongameMessages = await OnGameMessage.find(filter)
          .populate('senderId', 'name')
          .sort({ sentAt: -1 })
          .limit(maxResults);

        // I destinatari sono gli altri partecipanti della conversazione
        const threads = await OnGameThread.find({ _id: { $in: ongameMessages.map(m => m.onGameThreadId) } })
          .populate('participants', 'name')
          .lean();
        const threadById = new Map(threads.map(t => [t._id.toString(), t]));

        results.push(...ongameMessages.map(msg => ({
          messageType: 'ongame',
          messageId: msg._id,
          content: msg.content,
          subject: msg.subject,
          sender: msg.senderId,
          category: msg.category,
          recipients: ((threadById.get(msg.onGameThreadId.toString())?.participants ?? []) as unknown as { _id: { toString(): string }; name: string }[])
            .filter(p => p._id.toString() !== (msg.senderId as unknown as { _id: { toString(): string } })._id.toString()),
          timestamp: msg.sentAt
        })));
      }
      
      // Search OffGame messages
      if (!messageType || messageType === 'offgame') {
        let filter: any = {
          content: { $regex: escapedQuery, $options: 'i' },
          deletedAt: { $exists: false }
        };
        
        if (senderObjectId) filter.senderId = senderObjectId;
        if (fromDate) filter.sentAt = { $gte: fromDate };
        if (toDate) filter.sentAt = { ...filter.sentAt, $lte: toDate };
        
        const offgameMessages = await OffGameChatMessage.find(filter)
          .populate('senderId', 'name')
          .populate('chatId', 'name')
          .sort({ sentAt: -1 })
          .limit(maxResults);
        
        results.push(...offgameMessages.map(msg => ({
          messageType: 'offgame',
          messageId: msg._id,
          content: msg.content,
          sender: msg.senderId,
          chat: msg.chatId,
          timestamp: msg.sentAt,
          editedAt: msg.editedAt,
          wasEdited: !!msg.editedAt
        })));
      }
      
      // Sort all results by timestamp
      results.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      res.json(successResponse(
        {
          messages: results.slice(0, Number.parseInt(limit as string)),
          totalFound: results.length,
          searchQuery: query
        },
        undefined,
        getRequestId(req)
      ));
      
    } catch (error: any) {
      logger.error('Failed to search messages', {
        query: req.query.query,
        error: error instanceof Error ? error.message : String(error)
      });
      
      res.status(500).json(errorResponse(
        'Impossibile cercare i messaggi',
        'MESSAGE_SEARCH_ERROR',
        undefined,
        500,
        getRequestId(req)
      ));
    }
  }

  /**
   * Resolve appeal for moderation action
   * PUT /admin/chat/moderation-actions/:actionId/resolve-appeal
   */
  static async resolveAppeal(req: Request<{ actionId: string }>, res: Response): Promise<void> {
    const { actionId } = req.params;
    const { resolution, resolutionNotes } = req.body;
    const moderatorId = req.user!.userId;
    const moderatorUsername = req.user!.username;
    
    try {
      const action = await ChatModerationAction.findOne({
        _id: actionId,
        wasAppealed: true,
        appealResolvedAt: { $exists: false }
      });
      
      if (!action) {
        res.status(404).json(errorResponse(
          'Ricorso non trovato o già risolto',
          'APPEAL_NOT_FOUND',
          undefined,
          404,
          getRequestId(req)
        ));
        return;
      }
      
      // Update appeal resolution
      action.appealResolution = resolutionNotes;
      action.appealResolvedAt = new Date();
      action.appealResolvedBy = moderatorId;
      
      // If appeal is upheld, deactivate the action
      if (resolution === 'upheld') {
        action.isActive = false;
      }
      
      await action.save();
      
      logger.info('Appeal resolved', {
        actionId,
        resolution,
        moderatorId,
        originalAction: action.action,
        targetCharacter: action.targetCharacterName
      });
      
      res.json(updateResponse(
        {
          actionId,
          resolution,
          resolvedAt: action.appealResolvedAt
        },
        'Ricorso risolto con successo',
        getRequestId(req)
      ));
      
    } catch (error: any) {
      logger.error('Failed to resolve appeal', {
        actionId,
        moderatorId,
        error: error instanceof Error ? error.message : String(error)
      });
      
      res.status(500).json(errorResponse(
        'Impossibile risolvere il ricorso',
        'RESOLVE_APPEAL_ERROR',
        undefined,
        500,
        getRequestId(req)
      ));
    }
  }

  // Helper Methods

  private static async applyModerationAction(message: any, action: string, modifiedContent?: string): Promise<void> {
    try {
      switch (action) {
        case 'hide':
          // Mark message as hidden (implementation depends on message schema)
          if (message.isHidden !== undefined) {
            message.isHidden = true;
            await message.save();
          }
          break;
        
        case 'delete':
          // Soft delete the message
          message.deletedAt = new Date();
          await message.save();
          break;
        
        case 'edit_content':
          if (modifiedContent) {
            message.originalContent = message.content;
            message.content = modifiedContent;
            message.editedAt = new Date();
            message.editedByModerator = true;
            await message.save();
          }
          break;
        
        case 'restore':
          // Restore previously deleted/hidden message
          if (message.isHidden !== undefined) message.isHidden = false;
          if (message.deletedAt) message.deletedAt = undefined;
          await message.save();
          break;
      }
    } catch (error: any) {
      logger.error('Failed to apply moderation action to message', {
        messageId: message._id,
        action,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  private static async notifyModerationAction(notification: any): Promise<void> {
    try {
      await redis.publish('moderation:action', JSON.stringify({
        ...notification,
        timestamp: new Date().toISOString()
      }));
    } catch (error: any) {
      logger.warn('Failed to notify moderation action', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }
}
