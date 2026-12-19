import { Router } from 'express';
import { OnGameMailController } from '../controllers/OnGameMailController';
import { AdminAuthMiddleware } from '../middleware/adminAuth';
import { requireViewPermission } from '../utils/permissions';

const router = Router();

// La posta dei giocatori è privata: leggerla è moderazione e va lasciata in traccia (audit).
// Fino al 2026-12-19 qui bastava l'accesso al pannello: chiunque poteva leggere ed eliminare tutta la posta.
router.use(AdminAuthMiddleware.requireAdminAccess);

// ==============================
// OnGame Mail Routes
// ==============================

router.get(
  '/ongame',
  requireViewPermission('messaging.moderation.manage'),
  AdminAuthMiddleware.logAdminAction('view_ongame_mail_list', 'mail_moderation'),
  OnGameMailController.getMessages
);

router.get('/ongame/stats', requireViewPermission('messaging.moderation.manage'), OnGameMailController.getStats);

router.get(
  '/ongame/:id',
  requireViewPermission('messaging.moderation.manage'),
  AdminAuthMiddleware.logAdminAction('view_ongame_mail', 'mail_moderation'),
  OnGameMailController.getMessage
);

// Eliminazione permanente
router.delete(
  '/ongame/:id/hard',
  requireViewPermission('messaging.detail.delete'),
  AdminAuthMiddleware.logAdminAction('hard_delete_ongame_mail', 'mail_moderation'),
  OnGameMailController.hardDelete
);

// Archiviazione (soft delete, per entrambi i lati)
router.post(
  '/ongame/:id/soft-delete',
  requireViewPermission('messaging.moderation.manage'),
  AdminAuthMiddleware.logAdminAction('soft_delete_ongame_mail', 'mail_moderation'),
  OnGameMailController.softDelete
);

router.post(
  '/ongame/bulk-delete',
  requireViewPermission('messaging.detail.delete'),
  AdminAuthMiddleware.logAdminAction('bulk_delete_ongame_mail', 'mail_moderation'),
  OnGameMailController.bulkDelete
);

export default router;
