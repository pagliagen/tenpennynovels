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
    subject: string | undefined,
    source?: { kind: 'transfer'; refId: string }
  ) {
    const message = await OnGameMessage.create({
      onGameThreadId: thread._id,
      category: thread.category,
      senderId,
      ...(subject?.trim() ? { subject: subject.trim() } : {}),
      content,
      sentAt: new Date(),
      ...(source ? { source } : {})
    });

    const inc: Record<string, number> = {};
    for (const p of thread.participants) {
      if (!p.equals(senderId)) inc[`unreadCount.${p.toString()}`] = 1;
    }
    await OnGameThread.updateOne(
      { _id: thread._id },
      { $set: { lastMessageAt: message.sentAt, lastMessagePreview: preview(content) }, $inc: inc }
    );

    // Avvisa dal vivo gli altri partecipanti (room personale `character_<id>`; il frontend ricarica l'elenco)
    const io = getSocketIO();
    for (const p of thread.participants) {
      if (!p.equals(senderId)) {
        io?.to(`character_${p.toString()}`).emit('ongame:message_delivered', {
          threadId: thread._id.toString(),
          messageId: message._id.toString()
        });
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

  /**
   * Consegna oggetto scritta dal sistema dopo un passaggio fra personaggi.
   * Idempotente per `transferId`. Non solleva mai: un errore qui non deve far fallire il passaggio.
   */
  static async recordObjectDelivery(params: {
    transferId: string;
    fromId: Oid;
    toId: Oid;
    text: string;
  }): Promise<void> {
    try {
      if (await OnGameMessage.exists({ 'source.refId': params.transferId })) return;
      const thread = await this.findOrCreatePairThread('oggetto', params.fromId, params.toId);
      await this.append(thread, params.fromId, params.text, undefined, { kind: 'transfer', refId: params.transferId });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return; // doppia chiamata: già registrata
      logger.error('Consegna oggetto non registrata nella Posta ON', { error, transferId: params.transferId });
    }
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
