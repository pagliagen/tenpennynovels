import { Router } from 'express';
import { ModerationAlertController } from '../controllers/ModerationAlertController';
import { AdminAuthMiddleware } from '../middleware/adminAuth';
import { requireViewPermission } from '../utils/permissions';

const router = Router();

router.use(AdminAuthMiddleware.requireAdminAccess);

router.get('/alerts/stats',
  requireViewPermission(['chat.view_moderation', 'forum.manage']), ModerationAlertController.getStats);
router.get('/alerts',
  requireViewPermission(['chat.view_moderation', 'forum.manage']), ModerationAlertController.getAlerts);
router.get('/alerts/:id',
  requireViewPermission(['chat.view_moderation', 'forum.manage']), ModerationAlertController.getAlertById);
router.patch('/alerts/:id/review',
  requireViewPermission(['chat.view_moderation', 'forum.manage']), ModerationAlertController.reviewAlert);

export default router;
