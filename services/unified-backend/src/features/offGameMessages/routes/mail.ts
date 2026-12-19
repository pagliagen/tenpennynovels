import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { OffGameMailController } from '../controllers/OffGameMailController';
import { AdminAuthMiddleware } from '@modules/admin/middleware/adminAuth';
import { requireViewPermission } from '@modules/admin/utils/permissions';

const router = Router();

// CodeQL "Missing rate limiting": il rate limiting IP-based sotto è un fix mirato al finding CodeQL.
// L'autenticazione e i permessi di queste route sono nel router (`requireAdminAccess` + `requireViewPermission`).
const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
  handler: (_req, res) => {
    res.status(429).json({
      result: false,
      error: 'Troppe richieste, riprova più tardi.',
      code: 'MAIL_RATE_LIMIT_EXCEEDED'
    });
  }
});

// Le 3 route distruttive avevano già AdminAuthMiddleware.sensitiveOperationLimit()
// (Redis, 10/ora) ma CodeQL non lo riconosce come rate limiting — la sua analisi
// statica cerca specificamente il pattern express-rate-limit. Questo limiter si
// aggiunge, non sostituisce: prima linea di difesa economica riconosciuta da
// CodeQL, il controllo Redis più severo resta a valle.
const destructiveLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
  handler: (_req, res) => {
    res.status(429).json({
      result: false,
      error: 'Troppe richieste, riprova più tardi.',
      code: 'MAIL_RATE_LIMIT_EXCEEDED'
    });
  }
});

// ==============================
// OffGame Mail Routes
// ==============================

// List OffGame messages with filters
// Posta e chat dei giocatori sono private: serve il permesso di moderazione e le letture finiscono nell'audit.
// Fino al 2026-12-19 bastava l'accesso al pannello.
// Il limitatore viene PRIMA dell'autenticazione, che altrimenti si può martellare senza freno.
router.use(readLimiter);
router.use(AdminAuthMiddleware.requireAdminAccess);

router.get('/offgame', readLimiter, requireViewPermission('messaging.moderation.manage'), AdminAuthMiddleware.logAdminAction('view_offgame_mail_list', 'mail_moderation'), OffGameMailController.getMessages);

// Get OffGame statistics
router.get('/offgame/stats', readLimiter, requireViewPermission('messaging.moderation.manage'), OffGameMailController.getStats);

// Get single OffGame message
router.get('/offgame/:id', readLimiter, requireViewPermission('messaging.moderation.manage'), AdminAuthMiddleware.logAdminAction('view_offgame_mail', 'mail_moderation'), OffGameMailController.getMessage);

// Hard delete OffGame message (permanent)
router.delete('/offgame/:id/hard', destructiveLimiter, requireViewPermission('messaging.detail.delete'), AdminAuthMiddleware.logAdminAction('hard_delete_offgame_mail', 'mail_moderation'), AdminAuthMiddleware.sensitiveOperationLimit(), OffGameMailController.hardDelete);

// Soft delete OffGame message
router.post('/offgame/:id/soft-delete', destructiveLimiter, requireViewPermission('messaging.moderation.manage'), AdminAuthMiddleware.logAdminAction('soft_delete_offgame_mail', 'mail_moderation'), AdminAuthMiddleware.sensitiveOperationLimit(), OffGameMailController.softDelete);

// Bulk delete OffGame messages
router.post('/offgame/bulk-delete', destructiveLimiter, requireViewPermission('messaging.detail.delete'), AdminAuthMiddleware.logAdminAction('bulk_delete_offgame_mail', 'mail_moderation'), AdminAuthMiddleware.sensitiveOperationLimit(), OffGameMailController.bulkDelete);

export default router;
