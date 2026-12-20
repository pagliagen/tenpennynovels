import { Router } from 'express';
import { SessionManagementController } from '../controllers/SessionManagementController';
import { AdminAuthMiddleware } from '../middleware/adminAuth';
import { requireViewPermission } from '../utils/permissions';

const router = Router();

// Questo router è montato su `/` (index.ts): un `use` senza percorso girerebbe per OGNI richiesta admin che
// lo attraversa, comprese quelle dei router montati dopo (chat-logs, cdn, mail, moderation…), e le negherebbe
// a chi non ha `system.view_logs`. Per questo i middleware sono limitati ai prefissi delle sue rotte.
const OWN_PATHS = ['/sessions', '/session-templates'];

router.use(OWN_PATHS, AdminAuthMiddleware.requireAdminAccess);
// Nessuna pagina del gestionale le usa e non esiste un permesso dedicato: riservate a chi ha `system.view_logs`.
router.use(OWN_PATHS, requireViewPermission('system.view_logs'));

// Session management overview and statistics
router.get('/sessions/overview',
  SessionManagementController.getSessionOverview
);

// Get sessions pending XP assignment for current master
router.get('/sessions/pending-xp-assignment',
  SessionManagementController.getPendingXPAssignment
);

// Session management and monitoring
router.get('/sessions',
  SessionManagementController.getSessions
);

router.get('/sessions/:sessionId',
  SessionManagementController.getSessionDetail
);

// Session status management (admin actions)
router.put('/sessions/:sessionId/status',
  SessionManagementController.updateSessionStatus
);

// Session analytics and reporting
router.get('/sessions/analytics',
  SessionManagementController.getSessionAnalytics
);

// Session templates management
router.get('/session-templates',
  SessionManagementController.getSessionTemplates
);

export default router;