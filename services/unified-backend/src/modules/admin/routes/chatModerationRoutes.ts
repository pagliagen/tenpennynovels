import { Router } from 'express';
import { ChatModerationController } from '../controllers/ChatModerationController';
import { AdminAuthMiddleware } from '../middleware/adminAuth';
import { requireViewPermission } from '../utils/permissions';

const router = Router();

// Montato su `/`: l'autenticazione vale solo per le sue rotte `/chat/*`, non per i router montati dopo.
router.use('/chat', AdminAuthMiddleware.requireAdminAccess);

// Chat moderation overview and statistics
router.get('/chat/overview',
  requireViewPermission('chat.view_moderation'),
  ChatModerationController.getChatModerationOverview
);

// Message report management
router.get('/chat/reports',
  requireViewPermission('chat.view_reports'),
  ChatModerationController.getReports
);

// Take moderation actions
router.post('/chat/moderation-action',
  requireViewPermission('chat.view_moderation'),
  ChatModerationController.takeModerationAction
);

// View moderation actions
router.get('/chat/moderation-actions',
  requireViewPermission('chat.view_moderation'),
  ChatModerationController.getModerationActions
);

// Message search across all systems
router.get('/chat/search-messages',
  requireViewPermission('chat.search_messages'),
  ChatModerationController.searchMessages
);

// Appeal resolution
router.put('/chat/moderation-actions/:actionId/resolve-appeal',
  requireViewPermission('chat.view_moderation'),
  ChatModerationController.resolveAppeal
);

export default router;