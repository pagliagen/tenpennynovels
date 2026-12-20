import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { requireViewPermission } from '@modules/admin/utils/permissions';
import { EditorialAiController } from '../controllers/EditorialAiController';

const router = express.Router();

// Le chiamate al modello sono lente: limite per IP più basso delle altre rotte admin.
router.use(rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
}));
router.use(AdminAuthMiddleware.requireAdminAccess);

// La descrizione SEO si genera E si salva sul documento: serve il permesso di modificarlo.
router.post(
  '/documents/:documentId/generate-seo',
  AdminAuthMiddleware.requireGranularPermission('documents.update'),
  AdminAuthMiddleware.logAdminAction('generate_document_seo', 'editorial'),
  EditorialAiController.generateSeo
);

export default router;
