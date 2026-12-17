import { OffGameChatParticipant } from '../models/OffGameChatParticipant';
import { getSocketIO } from '@modules/game/websocket/socketInstance';

/** Avvisa i partecipanti attivi (room personale `character_<id>`) che il gruppo è cambiato: il gioco ricarica elenco e chat */
export async function broadcastChatUpdate(chatId: string, type: 'members_change' | 'avatar_change'): Promise<void> {
  const io = getSocketIO();
  if (!io) return;
  const participants = await OffGameChatParticipant.find({ chatId, isActive: true }).select('characterId');
  const eventData = { type, chatId, timestamp: new Date().toISOString(), data: {} };
  for (const p of participants) io.to(`character_${p.characterId}`).emit('offgame_chat_updated', eventData);
}
