import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { requireViewPermission } from '@modules/admin/utils/permissions';
import { CharacterReviewController } from '../controllers/CharacterReviewController';

const router = express.Router();

// Le chiamate al modello costano: limite per IP più basso delle altre rotte admin.
router.use(rateLimit({ windowMs: 60 * 1000, max: 20, keyGenerator: (req) => ipKeyGenerator(req.ip ?? '') }));
router.use(AdminAuthMiddleware.requireAdminAccess);

// Chi può approvare un personaggio può farsi aiutare a leggerlo: stesso permesso.
router.get('/:characterId', requireViewPermission('characters.detail.approve'), CharacterReviewController.get);
router.post(
  '/:characterId',
  requireViewPermission('characters.detail.approve'),
  AdminAuthMiddleware.logAdminAction('character.ai_review', 'character_management'),
  CharacterReviewController.run,
);

export default router;
