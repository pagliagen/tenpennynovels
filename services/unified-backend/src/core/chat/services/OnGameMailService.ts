import mongoose from 'mongoose';
import { OnGameMessage } from '../models/OnGameMessage';
import { OnGameThread, type IOnGameThread } from '../models/OnGameThread';
import {
  MAX_EVENT_PARTICIPANTS,
  MESSAGE_MAX_LENGTH,
  PAIR_CATEGORIES,
  SUBJECT_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  pairKeyOf,
  type OnGameCategory
} from '../constants/onGameCategories';
import { Character } from '@core/character/models/Character';
import { logger } from '@shared/utils/logger';
import { redis } from '@config/runtime/redis';
import { getSocketIO } from '@modules/game/websocket/socketInstance';

type Oid = mongoose.Types.ObjectId;

/** Errore di dominio: il controller lo traduce in 4xx con messaggio italiano */
export class OnGameMailError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: 400 | 403 | 404 | 409 = 400
  ) {
    super(message);
  }
}

const preview = (content: string): string => content.replace(/\s+/g, ' ').slice(0, 500);

/**
 * Posta ON: unico punto di scrittura. Nessun costo, nessun ritardo di consegna.
 * Vedi `.claude/rules/20-backend.md` («Posta ON»).
 */
export class OnGameMailService {
  /** Tutti i partecipanti devono essere personaggi approvati */
  private static async assertApproved(ids: Oid[]): Promise<void> {
    const found = await Character.countDocuments({ _id: { $in: ids }, playerStatus: 'approved' });
    if (found !== ids.length) {
      throw new OnGameMailError('Tutti i destinatari devono essere personaggi approvati', 'RECIPIENT_NOT_APPROVED', 400);
    }
  }

  private static validateText(content: string, subject?: string): void {
    if (!content || content.trim().length === 0) {
      throw new OnGameMailError('Il messaggio è vuoto', 'EMPTY_CONTENT');
    }
    if (content.length > MESSAGE_MAX_LENGTH) {
      throw new OnGameMailError(`Messaggio troppo lungo (max ${MESSAGE_MAX_LENGTH} caratteri)`, 'CONTENT_TOO_LONG');
    }
    if (subject && subject.length > SUBJECT_MAX_LENGTH) {
      throw new OnGameMailError(`Oggetto troppo lungo (max ${SUBJECT_MAX_LENGTH} caratteri)`, 'SUBJECT_TOO_LONG');
    }
  }

  /** Conversazione di coppia per tipologia: la trova o la crea (race sicura grazie all'indice unico) */
  static async findOrCreatePairThread(category: OnGameCategory, a: Oid, b: Oid): Promise<IOnGameThread> {
    if (!PAIR_CATEGORIES.includes(category)) {
      throw new OnGameMailError('Tipologia non a coppia', 'INVALID_CATEGORY');
    }
    const pairKey = pairKeyOf(a, b);
    const found = await OnGameThread.findOne({ category, pairKey });
    if (found) return found;
    try {
      return await OnGameThread.create({
        category,
        pairKey,
        participants: [a, b],
        lastMessageAt: new Date(),
        lastMessagePreview: ''
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const raced = await OnGameThread.findOne({ category, pairKey });
        if (raced) return raced;
      }
      throw error;
    }
  }

  /** Scrive un messaggio in un thread esistente: aggiorna anteprima e non letti degli altri */
  private static async append(
    thread: IOnGameThread,
    senderId: Oid,
    content: string,
    subject: string | undefined
  ) {
    const message = await OnGameMessage.create({
      onGameThreadId: thread._id,
      category: thread.category,
      senderId,
      ...(subject?.trim() ? { subject: subject.trim() } : {}),
      content,
      sentAt: new Date()
    });

    const inc: Record<string, number> = {};
    for (const p of thread.participants) {
      if (!p.equals(senderId)) inc[`unreadCount.${p.toString()}`] = 1;
    }
    await OnGameThread.updateOne(
      { _id: thread._id },
      { $set: { lastMessageAt: message.sentAt, lastMessagePreview: preview(content) }, $inc: inc }
    );

    // Il messaggio completo viaggia nell'evento: chi lo riceve lo appende alla conversazione e all'elenco
    // senza ricaricare niente (room personale `character_<id>`). Il mittente non riceve l'evento: usa la risposta HTTP.
    const io = getSocketIO();
    if (io) {
      try {
        const [fresh, populated] = await Promise.all([
          OnGameThread.findById(thread._id).populate('participants', 'name surname avatar').lean(),
          OnGameMessage.findById(message._id).populate('senderId', 'name surname avatar').lean()
        ]);
        for (const p of thread.participants) {
          if (!p.equals(senderId)) {
            io.to(`character_${p.toString()}`).emit('ongame:message_delivered', {
              threadId: thread._id.toString(),
              messageId: message._id.toString(),
              thread: fresh,
              message: populated
            });
          }
        }
      } catch (error) {
        logger.error('Failed to emit OnGame message event', { error, messageId: message._id });
      }
    }

    this.publishModerationEvent(thread, message).catch((error) =>
      logger.error('Failed to publish OnGame moderation event', { error, messageId: message._id })
    );
    return message;
  }

  /** Posta / Telefonata / Consegna manuale verso un altro personaggio */
  static async sendToCharacter(params: {
    category: OnGameCategory;
    senderId: Oid;
    recipientId: Oid;
    subject?: string;
    content: string;
  }) {
    this.validateText(params.content, params.subject);
    if (params.senderId.equals(params.recipientId)) {
      throw new OnGameMailError('Non puoi scrivere a te stesso', 'INVALID_RECIPIENT');
    }
    await this.assertApproved([params.senderId, params.recipientId]);
    const thread = await this.findOrCreatePairThread(params.category, params.senderId, params.recipientId);
    return this.append(thread, params.senderId, params.content, params.subject);
  }

  /** Nuovo evento: conversazione a sé con titolo e più partecipanti (l'autore è il primo) */
  static async createEvent(params: { senderId: Oid; participantIds: Oid[]; title: string; content: string }) {
    this.validateText(params.content);
    const title = params.title?.trim();
    if (!title) throw new OnGameMailError('Il titolo dell\'evento è obbligatorio', 'TITLE_REQUIRED');
    if (title.length > TITLE_MAX_LENGTH) {
      throw new OnGameMailError(`Titolo troppo lungo (max ${TITLE_MAX_LENGTH} caratteri)`, 'TITLE_TOO_LONG');
    }
    const unique = new Map<string, Oid>();
    unique.set(params.senderId.toString(), params.senderId);
    for (const id of params.participantIds) unique.set(id.toString(), id);
    const participants = [...unique.values()];
    if (participants.length < 2) throw new OnGameMailError('Serve almeno un altro partecipante', 'RECIPIENTS_REQUIRED');
    if (participants.length > MAX_EVENT_PARTICIPANTS) {
      throw new OnGameMailError(`Troppi partecipanti (max ${MAX_EVENT_PARTICIPANTS})`, 'TOO_MANY_RECIPIENTS');
    }
    await this.assertApproved(participants);

    const thread = await OnGameThread.create({
      category: 'evento',
      participants,
      title,
      createdBy: params.senderId,
      lastMessageAt: new Date(),
      lastMessagePreview: ''
    });
    const message = await this.append(thread, params.senderId, params.content, undefined);
    return { thread, message };
  }

  /** Risposta in una conversazione esistente (qualunque tipologia): serve esserne partecipanti */
  static async reply(params: { threadId: Oid; senderId: Oid; subject?: string; content: string }) {
    this.validateText(params.content, params.subject);
    const thread = await OnGameThread.findById(params.threadId);
    if (!thread) throw new OnGameMailError('Conversazione non trovata', 'THREAD_NOT_FOUND', 404);
    if (!thread.participants.some((p) => p.equals(params.senderId))) {
      throw new OnGameMailError('Non partecipi a questa conversazione', 'FORBIDDEN', 403);
    }
    return this.append(thread, params.senderId, params.content, params.subject);
  }

  static async listThreads(characterId: Oid, page = 1, limit = 25) {
    const query = { participants: characterId };
    const [total, threads] = await Promise.all([
      OnGameThread.countDocuments(query),
      OnGameThread.find(query)
        .sort({ lastMessageAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('participants', 'name surname avatar')
        .lean()
    ]);
    return { threads, total, page, totalPages: Math.ceil(total / limit) };
  }

  /** Dettaglio con messaggi; aprirlo azzera i non letti di chi guarda */
  static async getThread(threadId: Oid, characterId: Oid) {
    const thread = await OnGameThread.findById(threadId).populate('participants', 'name surname avatar').lean();
    if (!thread) throw new OnGameMailError('Conversazione non trovata', 'THREAD_NOT_FOUND', 404);
    const isParticipant = thread.participants.some(
      (p: unknown) => (p as { _id: Oid })._id.toString() === characterId.toString()
    );
    if (!isParticipant) throw new OnGameMailError('Non partecipi a questa conversazione', 'FORBIDDEN', 403);

    const messages = await OnGameMessage.find({ onGameThreadId: threadId, deletedAt: { $exists: false } })
      .populate('senderId', 'name surname avatar')
      .sort({ sentAt: 1 })
      .lean();
    await OnGameThread.updateOne({ _id: threadId }, { $set: { [`unreadCount.${characterId.toString()}`]: 0 } });
    return { thread, messages };
  }

  /** Conversazioni (di chi cerca) con un messaggio che contiene il testo: solo ids, la lista la ricostruisce il client */
  static async searchThreadIds(characterId: Oid, q: string): Promise<string[]> {
    const term = q.trim().slice(0, 100);
    if (term.length < 2) return [];
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const mine = await OnGameThread.find({ participants: characterId }).select('_id').lean();
    if (mine.length === 0) return [];
    const ids = await OnGameMessage.find({
      onGameThreadId: { $in: mine.map((t) => t._id) },
      deletedAt: { $exists: false },
      $or: [{ content: re }, { subject: re }]
    }).distinct('onGameThreadId');
    return ids.map((id) => id.toString());
  }

  /** Azzera i non letti di chi ha già la conversazione aperta (l'evento in arrivo non deve contare) */
  static async markRead(threadId: Oid, characterId: Oid): Promise<void> {
    const res = await OnGameThread.updateOne(
      { _id: threadId, participants: characterId },
      { $set: { [`unreadCount.${characterId.toString()}`]: 0 } }
    );
    if (res.matchedCount === 0) throw new OnGameMailError('Conversazione non trovata', 'THREAD_NOT_FOUND', 404);
  }

  /** Azzera i non letti di tutte le conversazioni del personaggio */
  static async markAllRead(characterId: Oid): Promise<void> {
    await OnGameThread.updateMany({ participants: characterId }, { $set: { [`unreadCount.${characterId.toString()}`]: 0 } });
  }

  /** Esce da un evento: sparisce dall'elenco di chi esce, gli altri partecipanti restano (le coppie non si lasciano) */
  static async leaveEvent(threadId: Oid, characterId: Oid): Promise<void> {
    const res = await OnGameThread.updateOne(
      { _id: threadId, category: 'evento', participants: characterId },
      { $pull: { participants: characterId }, $unset: { [`unreadCount.${characterId.toString()}`]: '' } }
    );
    if (res.matchedCount === 0) throw new OnGameMailError('Evento non trovato', 'THREAD_NOT_FOUND', 404);
  }

  /** Il mittente elimina un proprio messaggio entro 5 minuti (master: sempre). Nascosto a tutti, copia in backup. */
  static async deleteMessage(messageId: Oid, characterId: Oid, isMaster: boolean): Promise<void> {
    const message = await OnGameMessage.findById(messageId);
    if (!message || message.deletedAt) throw new OnGameMailError('Messaggio non trovato', 'MESSAGE_NOT_FOUND', 404);
    if (!isMaster) {
      if (!message.senderId.equals(characterId)) {
        throw new OnGameMailError('Puoi eliminare solo i tuoi messaggi', 'FORBIDDEN', 403);
      }
      if (Date.now() - message.sentAt.getTime() > 5 * 60 * 1000) {
        throw new OnGameMailError('Non puoi eliminare messaggi inviati da più di 5 minuti', 'DELETE_TIME_EXPIRED', 403);
      }
    }
    const { MessageBackupService } = await import('@modules/game/services/MessageBackupService');
    await MessageBackupService.createBackup(message, 'ongame', characterId);
    message.deletedAt = new Date();
    await message.save();
  }

  /** Compatibile con il worker di moderazione (`recipientId` = primo altro partecipante) */
  private static async publishModerationEvent(thread: IOnGameThread, message: InstanceType<typeof OnGameMessage>) {
    const others = thread.participants.filter((p) => !p.equals(message.senderId));
    await redis.publish(
      'embedding:ongame_message:created',
      JSON.stringify({
        messageId: message._id.toString(),
        threadId: thread._id.toString(),
        senderId: message.senderId.toString(),
        recipientId: others[0]?.toString() ?? '',
        recipientIds: others.map((p) => p.toString()),
        messageType: thread.category,
        subject: message.subject ?? '',
        content: message.content,
        timestamp: Date.now()
      })
    );
  }
}
