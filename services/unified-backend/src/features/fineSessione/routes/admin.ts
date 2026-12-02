import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { SceneAdminController } from '../controllers/SceneAdminController';

const router = express.Router();

router.use(rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: (req) => ipKeyGenerator(req.ip ?? '') }));
router.use(AdminAuthMiddleware.requireAdminAccess);
router.use(AdminAuthMiddleware.requireGranularPermission('chat.scenes.manage'));

router.get('/', AdminAuthMiddleware.logAdminAction('list_chat_scenes', 'chat'), SceneAdminController.list);
router.get('/:sceneId', AdminAuthMiddleware.logAdminAction('view_chat_scene', 'chat'), SceneAdminController.detail);
router.post('/:sceneId/split', AdminAuthMiddleware.logAdminAction('split_chat_scene', 'chat'), SceneAdminController.split);

export default router;
