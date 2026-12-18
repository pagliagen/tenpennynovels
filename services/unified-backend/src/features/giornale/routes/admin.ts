import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { NewspaperManagementController } from '../controllers/NewspaperManagementController';

const router = express.Router();

router.use(rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: (req) => ipKeyGenerator(req.ip ?? '') }));
router.use(AdminAuthMiddleware.requireAdminAccess);
router.use(AdminAuthMiddleware.requireGranularPermission('newspaper.manage'));

router.get('/', NewspaperManagementController.list);
router.post('/', AdminAuthMiddleware.logAdminAction('create_newspaper_item', 'newspaper'), NewspaperManagementController.create);
router.patch('/:id', AdminAuthMiddleware.logAdminAction('update_newspaper_item', 'newspaper'), NewspaperManagementController.update);
router.delete('/:id', AdminAuthMiddleware.logAdminAction('delete_newspaper_item', 'newspaper'), NewspaperManagementController.remove);

export default router;
