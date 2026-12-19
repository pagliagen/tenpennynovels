import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { OccupationManagementController } from '../controllers/OccupationManagementController';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { requireViewPermission } from '@modules/admin/utils/permissions';

const router = Router();

// CodeQL (js/missing-rate-limiting): limiter generico prima ancora
// dell'auth check, per proteggere anche quest'ultimo da un flood.
const routeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
});
router.use(routeLimiter);

// Apply admin auth middleware to all occupation management routes
router.use(AdminAuthMiddleware.requireAdminAccess);

// Le occupazioni non hanno permessi propri: usano quelli delle skill (stesso dominio, e il menu del gestionale
// mostra la voce con `skills.access`). Fino al 2026-12-19 qualunque utente con accesso al pannello poteva
// crearle, modificarle, eliminarle e riscrivere in blocco i valori delle skill.
router.get('/', requireViewPermission('skills.access'), OccupationManagementController.getOccupations);
router.get('/stats', requireViewPermission('skills.access'), OccupationManagementController.getOccupationStats);
router.post(
  '/',
  requireViewPermission('skills.create'),
  AdminAuthMiddleware.logAdminAction('create_occupation', 'occupation_management'),
  OccupationManagementController.createOccupation
);
router.get('/:occupationId', requireViewPermission('skills.detail.view'), OccupationManagementController.getOccupationDetails);
router.put(
  '/:occupationId',
  requireViewPermission('skills.detail.update'),
  AdminAuthMiddleware.logAdminAction('update_occupation', 'occupation_management'),
  OccupationManagementController.updateOccupation
);
router.delete(
  '/:occupationId',
  requireViewPermission('skills.detail.delete'),
  AdminAuthMiddleware.logAdminAction('delete_occupation', 'occupation_management'),
  OccupationManagementController.deleteOccupation
);

// Bulk operations
router.post(
  '/bulk',
  requireViewPermission('skills.detail.update'),
  AdminAuthMiddleware.logAdminAction('bulk_occupation_operations', 'occupation_management'),
  OccupationManagementController.bulkOccupationOperations
);
router.post(
  '/bulk-update-skills',
  requireViewPermission('skills.detail.update'),
  AdminAuthMiddleware.logAdminAction('bulk_update_occupation_skills', 'occupation_management'),
  OccupationManagementController.bulkUpdateSkillValues
);

export default router;
