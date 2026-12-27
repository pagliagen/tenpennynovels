import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthMiddleware } from '@modules/game/middleware/auth';
import { requireGamePermission } from '@modules/game/middleware/gamePermissions';
import { FinancialController } from '../controllers/FinancialController';
import { ServicesController } from '../controllers/ServicesController';
import { BankController } from '../controllers/BankController';

const router = Router();

// Rate limiting for continuative-services routes (same style as locations.ts)
// Copia propria: prima condivisa con le route shop in modules/game/routes/economy.ts,
// ora separata — shop e servizi continuativi non condividono più lo stesso budget
// di rate-limit (stessi parametri, ma contatori indipendenti).
const servicesReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: {
    result: false,
    error: 'Troppe richieste, riprova più tardi.',
    code: 'ECONOMY_RATE_LIMIT_EXCEEDED',
    timestamp: new Date().toISOString()
  }
});

const servicesWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: {
    result: false,
    error: 'Troppe richieste, riprova più tardi.',
    code: 'ECONOMY_RATE_LIMIT_EXCEEDED',
    timestamp: new Date().toISOString()
  }
});

// Il bonifico sposta denaro: limite più stretto delle letture
const bankTransferLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: {
    result: false,
    error: 'Troppi bonifici in poco tempo, riprova fra un minuto.',
    code: 'ECONOMY_RATE_LIMIT_EXCEEDED',
    timestamp: new Date().toISOString()
  }
});

// ========================================================================
// BANCA: saldo, bonifici, registro delle transazioni
// ========================================================================

router.get('/economy/bank',
  servicesReadLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:wallet:read'),
  BankController.getWallet
);

router.get('/economy/bank/transactions',
  servicesReadLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:transactions:read'),
  BankController.listTransactions
);

router.post('/economy/bank/transfer',
  bankTransferLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:transfer'),
  BankController.transfer
);

router.post('/economy/bank/deposit',
  bankTransferLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:transfer'),
  BankController.move('deposit')
);

router.post('/economy/bank/withdraw',
  bankTransferLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:transfer'),
  BankController.move('withdraw')
);

// ========================================================================
// CONTINUATIVE SERVICES (servitù, comunicazioni, trasporti, sicurezza)
// ========================================================================

router.get('/economy/services',
  servicesReadLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:services:read'),
  ServicesController.getServices
);

router.post('/economy/services/:serviceId/subscribe',
  servicesWriteLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:services:subscribe'),
  ServicesController.subscribeService
);

router.post('/economy/services/:serviceId/unsubscribe',
  servicesWriteLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:economy:services:subscribe'),
  ServicesController.unsubscribeService
);

router.post('/economy/admin/force-service-renewal',
  servicesWriteLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:admin:economy:services:renew'),
  ServicesController.adminForceRenewal
);

// ========================================================================
// FINANCIAL OPERATIONS (merged from finances.ts)
// ========================================================================

// Administrative endpoints (require admin permissions)
router.post('/economy/admin/reset-credit',
  servicesWriteLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:admin:economy:reset-credit'),
  FinancialController.adminResetCredit
);

router.get('/economy/admin/status',
  servicesReadLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:admin:economy:status'),
  FinancialController.getSystemStatus
);

export default router;
