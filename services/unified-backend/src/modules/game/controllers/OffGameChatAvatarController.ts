import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { OffGameChat, broadcastChatUpdate } from '@features/offGameMessages/api';
import { CDNService } from '../../admin/services/CDNService';
import { logger } from '../logger';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';

/**
 * Foto del gruppo OFF-GAME (solo admin del gruppo). Riusa CDNService come l'avatar del personaggio;
 * sta in `modules/game` perché le feature non importano il modulo admin della CDN.
 */
export class OffGameChatAvatarController {
  static async upload(req: Request<{ id: string }>, res: Response): Promise<void> {
    const reject = (status: number, message: string, code: string): void => {
      res.status(status).json(errorResponse(message, code, undefined, status, getRequestId(req)));
    };
    try {
      const { id: chatId } = req.params;
      const me = req.character!.characterId;
      if (!mongoose.isValidObjectId(chatId)) return reject(400, 'Richiesta non valida', 'INVALID_REQUEST');
      if (!req.file) return reject(400, 'Nessun file fornito', 'NO_FILE');

      const chat = await OffGameChat.findOne({ _id: chatId, participants: me, isActive: true, type: 'group' });
      if (!chat) return reject(404, 'Gruppo non trovato', 'CHAT_NOT_FOUND');
      if (!chat.admins.some((a: { equals(other: unknown): boolean }) => a.equals(me))) {
        return reject(403, 'Solo gli admin del gruppo possono cambiare la foto', 'INSUFFICIENT_PERMISSIONS');
      }

      const result = await CDNService.processAndUpload(req.file, 'chats', chatId);
      chat.avatar = result.url;
      await chat.save();
      await broadcastChatUpdate(chatId, 'avatar_change');

      logger.info('OffGame group avatar uploaded', { chatId, by: me, url: result.url });
      res.status(201).json(successResponse(result, 'Foto del gruppo aggiornata', getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error uploading group avatar:', error);
      reject(500, 'Errore durante il caricamento', 'AVATAR_UPLOAD_ERROR');
    }
  }
}
