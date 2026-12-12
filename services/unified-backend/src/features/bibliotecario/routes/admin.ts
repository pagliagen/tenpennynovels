import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { QuestionArchiveController } from '../controllers/QuestionArchiveController';

const router = express.Router();

router.use(rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: (req) => ipKeyGenerator(req.ip ?? '') }));
router.use(AdminAuthMiddleware.requireAdminAccess);
router.use(AdminAuthMiddleware.requireGranularPermission('librarian.questions.manage'));

router.get('/', AdminAuthMiddleware.logAdminAction('list_librarian_questions', 'documents'), QuestionArchiveController.list);
router.get('/stats', QuestionArchiveController.stats);
router.get('/sections', QuestionArchiveController.sections);
router.patch('/:id', AdminAuthMiddleware.logAdminAction('review_librarian_question', 'documents'), QuestionArchiveController.review);
router.delete('/:id', AdminAuthMiddleware.logAdminAction('delete_librarian_question', 'documents'), QuestionArchiveController.remove);

export default router;
