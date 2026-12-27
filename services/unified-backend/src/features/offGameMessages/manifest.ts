import type { FeatureManifest } from '@core/features/types';
import offGameChatsRoutes from './routes/offGameChats';
import messagingSystemRoutes from './routes/messagingSystem';
import mailRoutes from './routes/mail';

/**
 * Chat OFF-GAME fra giocatori, dirette e di gruppo (OffGameChat, OffGameChatMessage, OffGameChatParticipant),
 * più la moderazione dal gestionale. Il secondo sistema a thread 1-a-1 (OffGameThread/OffGameMessage),
 * mai usato, è stato rimosso il 2026-12-27.
 *
 * Difetti noti: ChatMonitoringController legge la collection `offgame_chat_messages`, quella vera è
 * `offgamechatmessages`; MessagingSystemController.moderateParticipant legge `characterId` ma la rotta
 * dichiara `:participantId`. La moderazione automatica parte dal post-save di OffGameChatMessage
 * (`utils/moderationEvent.ts`) e il worker crea solo una segnalazione.
 */
export const offGameMessages: FeatureManifest = {
  key: 'offGameMessages',
  title: 'Messaggi fuori gioco',
  description: 'Messaggistica OOC tra giocatori: chat dirette e di gruppo',
  routes: [
    { scope: 'game', path: '/', router: offGameChatsRoutes },
    { scope: 'admin', path: '/messaging', router: messagingSystemRoutes },
    { scope: 'admin', path: '/mail', router: mailRoutes },
  ],
};
