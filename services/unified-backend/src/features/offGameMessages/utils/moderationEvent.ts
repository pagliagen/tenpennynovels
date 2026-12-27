import { redis } from '@config/runtime/redis';
import { logger } from '@shared/utils/logger';

const CHANNEL = 'embedding:offgame_message:created';

/**
 * Chiede al worker di passare un messaggio di chat OFF-GAME al modello di moderazione (locale, niente esce dal
 * server). Solo segnalazione: non blocca e non solleva mai, l'invio del messaggio non deve dipenderne.
 * Il campo si chiama `offGameChatId` di proposito: `chatId` verrebbe scambiato dal worker per un messaggio di location.
 */
export function publishOffGameModeration(message: { _id: unknown; chatId: unknown; senderId: unknown; content: string }): void {
  const event = {
    eventId: `offgame_${String(message._id)}`,
    timestamp: new Date(),
    messageId: String(message._id),
    offGameChatId: String(message.chatId),
    senderId: String(message.senderId),
    content: message.content,
  };
  redis.publish(CHANNEL, JSON.stringify(event)).catch((error: unknown) => {
    logger.warn('Moderazione chat OFF-GAME non richiesta', { error, messageId: event.messageId });
  });
}
